/**
 * Push-up repetition detector.
 *
 * Pure state machine fed with pose landmarks (normalised image coordinates,
 * y grows downwards). It has no DOM or camera dependency so the full counting
 * logic can be unit-tested.
 *
 * A repetition only counts after a complete TOP -> DOWN (held) -> UP cycle
 * with a stable plank body, correct hand placement and plausible timing.
 */

export interface PoseLandmark {
  x: number;
  y: number;
  z?: number;
  visibility?: number;
}

export interface PoseFrame {
  landmarks: PoseLandmark[];
  timestampMs: number;
  /** Video width / height. Angles are measured in square pixels when set. */
  aspectRatio?: number;
}

export type Side = 'left' | 'right';

export interface PushupConfig {
  minVisibility: number;
  downAngle: number;
  upAngle: number;
  bottomHoldMs: number;
  topFrames: number;
  minRepMs: number;
  maxRepMs: number;
  maxTorsoTiltDeg: number;
  minHipAngle: number;
  minTorsoLen: number;
  maxTorsoLen: number;
  minPoseSpan: number;
  edgeMargin: number;
  releaseDelta: number;
  riseDelta: number;
  /** A completely lost pose drops the current rep after this long. */
  noPoseGraceMs: number;
  /** A visible but badly framed or bent body is tolerated this long before a rep is dropped. */
  badFrameGraceMs: number;
  /** Corrective pose cues are shown only after the problem has persisted this long. */
  statusCueDelayMs: number;
  repFlashMs: number;
}

export const DEFAULT_PUSHUP_CONFIG: PushupConfig = {
  minVisibility: 0.5,
  downAngle: 105,
  upAngle: 140,
  bottomHoldMs: 60,
  topFrames: 2,
  minRepMs: 650,
  maxRepMs: 12_000,
  maxTorsoTiltDeg: 60,
  minHipAngle: 130,
  minTorsoLen: 0.07,
  maxTorsoLen: 0.62,
  minPoseSpan: 0.13,
  edgeMargin: 0.006,
  releaseDelta: 10,
  riseDelta: 20,
  noPoseGraceMs: 200,
  badFrameGraceMs: 800,
  statusCueDelayMs: 350,
  repFlashMs: 800,
};

export type AnalysisStatus = 'OK' | 'NO_POSE' | 'TOO_CLOSE' | 'TOO_FAR' | 'BAD_BODY';

export interface PoseAnalysis {
  status: AnalysisStatus;
  side: Side | null;
  elbowAngle: number | null;
  torsoAngle: number | null;
  hipAngle: number | null;
  visibility: number;
}

export type CueCode =
  | 'NO_POSE'
  | 'TOO_CLOSE'
  | 'TOO_FAR'
  | 'BAD_BODY'
  | 'WAITING_TOP'
  | 'TOP'
  | 'DESCENDING'
  | 'BOTTOM'
  | 'ASCENDING'
  | 'REP_COUNTED'
  | 'TOO_FAST'
  | 'SHALLOW';

export type CueTone = 'neutral' | 'good' | 'warn';

export interface Cue {
  code: CueCode;
  text: string;
  tone: CueTone;
}

export interface CompletedRep {
  index: number;
  durationMs: number;
  depthAngle: number;
  completedAtMs: number;
}

export interface EngineOutput {
  state: 'WAITING_TOP' | 'TOP' | 'DESCENDING' | 'BOTTOM' | 'ASCENDING' | AnalysisStatus;
  poseValid: boolean;
  reps: number;
  repCounted: boolean;
  cue: Cue;
  analysis: PoseAnalysis;
  lastRep: CompletedRep | null;
  /** 0..1, 180 is fully straight. Useful for a live angle readout. */
  elbowAngle: number | null;
}

const LEFT = { shoulder: 11, elbow: 13, wrist: 15, hip: 23, ankle: 27 };
const RIGHT = { shoulder: 12, elbow: 14, wrist: 16, hip: 24, ankle: 28 };

type InternalState = 'WAITING_TOP' | 'TOP' | 'DESCENDING' | 'BOTTOM' | 'ASCENDING';

export const CUE_TEXT: Record<CueCode, { text: string; tone: CueTone }> = {
  NO_POSE: { text: 'Position not detected', tone: 'neutral' },
  TOO_CLOSE: { text: 'Move back a little', tone: 'warn' },
  TOO_FAR: { text: 'Move closer to the camera', tone: 'warn' },
  BAD_BODY: { text: 'Keep your body straight', tone: 'warn' },
  WAITING_TOP: { text: 'Push up to start', tone: 'neutral' },
  TOP: { text: 'Ready. Go lower.', tone: 'good' },
  DESCENDING: { text: 'Go lower', tone: 'neutral' },
  BOTTOM: { text: 'Push up', tone: 'warn' },
  ASCENDING: { text: 'Push up', tone: 'neutral' },
  REP_COUNTED: { text: 'Rep counted', tone: 'good' },
  TOO_FAST: { text: 'Too fast. Full range, under control.', tone: 'warn' },
  SHALLOW: { text: 'Go lower. Full range only.', tone: 'warn' },
};

function isFinitePoint(p: PoseLandmark | undefined): p is PoseLandmark {
  return !!p && Number.isFinite(p.x) && Number.isFinite(p.y);
}

function visibilityOf(p: PoseLandmark | undefined): number {
  if (!p) return 0;
  return p.visibility === undefined ? 1 : Math.max(0, Math.min(1, p.visibility));
}

function distance(a: PoseLandmark, b: PoseLandmark): number {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

/** Angle in degrees at point b between rays b->a and b->c. */
export function angleAt(a: PoseLandmark, b: PoseLandmark, c: PoseLandmark): number {
  const v1x = a.x - b.x;
  const v1y = a.y - b.y;
  const v2x = c.x - b.x;
  const v2y = c.y - b.y;
  const m1 = Math.hypot(v1x, v1y);
  const m2 = Math.hypot(v2x, v2y);
  if (m1 < 1e-9 || m2 < 1e-9) return Number.NaN;
  const cos = Math.max(-1, Math.min(1, (v1x * v2x + v1y * v2y) / (m1 * m2)));
  return (Math.acos(cos) * 180) / Math.PI;
}

function emptyAnalysis(status: AnalysisStatus, partial?: Partial<PoseAnalysis>): PoseAnalysis {
  return {
    status,
    side: partial?.side ?? null,
    elbowAngle: partial?.elbowAngle ?? null,
    torsoAngle: partial?.torsoAngle ?? null,
    hipAngle: partial?.hipAngle ?? null,
    visibility: partial?.visibility ?? 0,
  };
}

/**
 * Inspect one pose frame and decide whether a valid, well-framed push-up
 * position is visible.
 */
export function analyzePose(
  landmarks: PoseLandmark[] | undefined | null,
  config = DEFAULT_PUSHUP_CONFIG,
  aspectRatio = 1,
): PoseAnalysis {
  if (!landmarks || landmarks.length < 29) return emptyAnalysis('NO_POSE');

  // MediaPipe normalises x by frame width and y by frame height separately.
  // Scale both axes to the shorter frame side so angles and lengths are
  // measured in square pixels. Without this, the same arm bend reads
  // differently on a 16:9 webcam, a 4:3 stream and a portrait phone camera.
  const aspect = Number.isFinite(aspectRatio) && aspectRatio > 0 ? aspectRatio : 1;
  const wide = aspect >= 1;
  const scaleX = wide ? aspect : 1;
  const scaleY = wide ? 1 : 1 / aspect;
  const frameW = wide ? aspect : 1;
  const frameH = wide ? 1 : 1 / aspect;
  const at = (index: number): PoseLandmark | undefined => {
    const p = landmarks[index];
    if (!isFinitePoint(p)) return undefined;
    return { x: p.x * scaleX, y: p.y * scaleY, z: p.z, visibility: p.visibility };
  };

  const sides: Array<{ name: Side; ids: typeof LEFT }> = [
    { name: 'left', ids: LEFT },
    { name: 'right', ids: RIGHT },
  ];

  let best: {
    name: Side;
    shoulder: PoseLandmark;
    elbow: PoseLandmark;
    wrist: PoseLandmark;
    hip: PoseLandmark;
    ankle: PoseLandmark | undefined;
    visibility: number;
  } | null = null;

  for (const side of sides) {
    const shoulder = at(side.ids.shoulder);
    const elbow = at(side.ids.elbow);
    const wrist = at(side.ids.wrist);
    const hip = at(side.ids.hip);
    if (!shoulder || !elbow || !wrist || !hip) {
      continue;
    }
    const visibility =
      (visibilityOf(shoulder) + visibilityOf(elbow) + visibilityOf(wrist) + visibilityOf(hip)) / 4;
    if (!best || visibility > best.visibility) {
      best = { name: side.name, shoulder, elbow, wrist, hip, ankle: at(side.ids.ankle), visibility };
    }
  }

  if (!best) return emptyAnalysis('NO_POSE');

  const base = {
    side: best.name,
    visibility: best.visibility,
    elbowAngle: angleAt(best.shoulder, best.elbow, best.wrist),
    torsoAngle: 0,
    hipAngle: null as number | null,
  };

  const individualMin = Math.min(
    visibilityOf(best.shoulder),
    visibilityOf(best.elbow),
    visibilityOf(best.wrist),
    visibilityOf(best.hip),
  );
  if (best.visibility < config.minVisibility || individualMin < config.minVisibility * 0.7) {
    return emptyAnalysis('NO_POSE', base);
  }
  if (!Number.isFinite(base.elbowAngle)) return emptyAnalysis('NO_POSE', base);

  const pts = [best.shoulder, best.elbow, best.wrist, best.hip];
  const xs = pts.map((p) => p.x);
  const ys = pts.map((p) => p.y);
  const minX = Math.min(...xs);
  const maxX = Math.max(...xs);
  const minY = Math.min(...ys);
  const maxY = Math.max(...ys);
  const torsoLen = distance(best.shoulder, best.hip);

  if (
    minX < config.edgeMargin ||
    maxX > frameW - config.edgeMargin ||
    minY < config.edgeMargin ||
    maxY > frameH - config.edgeMargin ||
    torsoLen > config.maxTorsoLen
  ) {
    return emptyAnalysis('TOO_CLOSE', base);
  }

  const span = Math.max(maxX - minX, maxY - minY);
  if (torsoLen < config.minTorsoLen || span < config.minPoseSpan) {
    return emptyAnalysis('TOO_FAR', base);
  }

  // Torso line relative to horizontal. In a side-view plank shoulder and hip
  // stay nearly level; piking or dropping the hips tilts the line.
  const dx = best.hip.x - best.shoulder.x;
  const dy = best.hip.y - best.shoulder.y;
  const torsoAngle = Math.abs((Math.atan2(dy, Math.abs(dx)) * 180) / Math.PI);
  base.torsoAngle = torsoAngle;

  // Hands must be below the shoulders, not raised above the head.
  if (best.wrist.y < best.shoulder.y - 0.04) {
    return emptyAnalysis('BAD_BODY', base);
  }
  if (torsoAngle > config.maxTorsoTiltDeg) {
    return emptyAnalysis('BAD_BODY', base);
  }

  if (best.ankle && visibilityOf(best.ankle) >= 0.5 && distance(best.hip, best.ankle) > 0.04) {
    const hipAngle = angleAt(best.shoulder, best.hip, best.ankle);
    if (Number.isFinite(hipAngle)) {
      base.hipAngle = hipAngle;
      if (hipAngle < config.minHipAngle) return emptyAnalysis('BAD_BODY', base);
    }
  }

  return { ...base, status: 'OK' };
}

export class PushupEngine {
  readonly config: PushupConfig;
  private state: InternalState = 'WAITING_TOP';
  private reps = 0;
  private lastRep: CompletedRep | null = null;
  private topFrames = 0;
  private repStartAt: number | null = null;
  private bottomStartAt: number | null = null;
  private bottomAt: number | null = null;
  private invalidSince: number | null = null;
  private noPoseSince: number | null = null;
  private lastValidAt: number | null = null;
  private lastTimestamp: number | null = null;
  private flash: { cue: CueCode; until: number } | null = null;

  constructor(config: Partial<PushupConfig> = {}) {
    this.config = { ...DEFAULT_PUSHUP_CONFIG, ...config };
  }

  get repCount(): number {
    return this.reps;
  }

  get lastCompletedRep(): CompletedRep | null {
    return this.lastRep;
  }

  reset(): void {
    this.state = 'WAITING_TOP';
    this.reps = 0;
    this.lastRep = null;
    this.topFrames = 0;
    this.repStartAt = null;
    this.bottomStartAt = null;
    this.bottomAt = null;
    this.invalidSince = null;
    this.noPoseSince = null;
    this.lastValidAt = null;
    this.lastTimestamp = null;
    this.flash = null;
  }

  private cueFor(ts: number): Cue {
    if (this.flash) {
      if (ts <= this.flash.until) return { code: this.flash.cue, ...CUE_TEXT[this.flash.cue] };
      this.flash = null;
    }
    return { code: this.state, ...CUE_TEXT[this.state] };
  }

  private resetCycle(next: InternalState = 'WAITING_TOP'): void {
    this.state = next;
    this.topFrames = 0;
    this.repStartAt = null;
    this.bottomStartAt = null;
    this.bottomAt = null;
  }

  process(frame: PoseFrame): EngineOutput {
    const ts = frame.timestampMs;
    const cfg = this.config;
    if (this.lastTimestamp !== null && ts < this.lastTimestamp) {
      // Timestamps must move forward; a backwards jump means the clock source
      // was reset, so start a fresh cycle without losing counted reps.
      this.resetCycle('WAITING_TOP');
    }
    this.lastTimestamp = ts;

    const analysis = analyzePose(frame.landmarks, cfg, frame.aspectRatio);

    if (analysis.status !== 'OK') {
      if (this.invalidSince === null) this.invalidSince = ts;
      if (analysis.status === 'NO_POSE') {
        if (this.noPoseSince === null) this.noPoseSince = ts;
      } else {
        this.noPoseSince = null;
      }
      // A continuously lost pose drops the rep quickly. Any framing or body
      // problem gets a longer grace window, even when a single lost frame
      // slips in, so one short glitch does not erase a rep in progress.
      const lostTooLong = this.noPoseSince !== null && ts - this.noPoseSince > cfg.noPoseGraceMs;
      const badTooLong = ts - this.invalidSince > cfg.badFrameGraceMs;
      if ((lostTooLong || badTooLong) && this.state !== 'WAITING_TOP') {
        this.resetCycle('WAITING_TOP');
      }
      // Do not flash a corrective cue for a single noisy frame: keep the
      // movement cue until the problem has persisted for a moment.
      const persistent = this.lastValidAt === null || ts - this.invalidSince >= cfg.statusCueDelayMs;
      const cue: Cue = persistent
        ? { code: analysis.status, ...CUE_TEXT[analysis.status] }
        : this.cueFor(ts);
      return {
        state: analysis.status,
        poseValid: false,
        reps: this.reps,
        repCounted: false,
        cue,
        analysis,
        lastRep: this.lastRep,
        elbowAngle: analysis.elbowAngle,
      };
    }

    // If the pose only reappears after the grace window, the movement was
    // interrupted and must restart from the top. Checked here as well because
    // the last invalid frame can be exactly on the grace boundary.
    if (this.invalidSince !== null) {
      const lostTooLong = this.noPoseSince !== null && ts - this.noPoseSince > cfg.noPoseGraceMs;
      const badTooLong = ts - this.invalidSince > cfg.badFrameGraceMs;
      if ((lostTooLong || badTooLong) && this.state !== 'WAITING_TOP') {
        this.resetCycle('WAITING_TOP');
      }
      this.invalidSince = null;
      this.noPoseSince = null;
    }
    this.lastValidAt = ts;

    // A long stalled partial movement expires.
    if (
      this.state !== 'WAITING_TOP' &&
      this.state !== 'TOP' &&
      this.repStartAt !== null &&
      ts - this.repStartAt > cfg.maxRepMs
    ) {
      this.resetCycle('WAITING_TOP');
    }

    const elbow = analysis.elbowAngle as number;
    let repCounted = false;

    switch (this.state) {
      case 'WAITING_TOP': {
        if (elbow >= cfg.upAngle) {
          this.topFrames += 1;
          if (this.topFrames >= cfg.topFrames) {
            this.state = 'TOP';
            this.topFrames = 0;
          }
        } else {
          this.topFrames = 0;
        }
        break;
      }
      case 'TOP': {
        if (elbow < cfg.upAngle - cfg.releaseDelta) {
          this.state = 'DESCENDING';
          this.repStartAt = ts;
          this.bottomStartAt = elbow <= cfg.downAngle ? ts : null;
          this.bottomAt = null;
        }
        break;
      }
      case 'DESCENDING': {
        if (elbow <= cfg.downAngle) {
          if (this.bottomStartAt === null) this.bottomStartAt = ts;
          if (ts - this.bottomStartAt >= cfg.bottomHoldMs) {
            this.state = 'BOTTOM';
            this.bottomAt = ts;
          }
        } else {
          if (this.bottomStartAt !== null && elbow > cfg.downAngle + 15) {
            // Did not hold the bottom: not a valid down phase.
            this.bottomStartAt = null;
          }
          if (elbow >= cfg.upAngle) {
            // Returned to the top without reaching a counted bottom.
            this.flash = { cue: 'SHALLOW', until: ts + cfg.repFlashMs };
            this.resetCycle('TOP');
          }
        }
        break;
      }
      case 'BOTTOM': {
        if (elbow >= cfg.upAngle) {
          const duration = this.repStartAt === null ? 0 : ts - this.repStartAt;
          if (this.bottomAt !== null && duration >= cfg.minRepMs) {
            this.reps += 1;
            repCounted = true;
            this.lastRep = {
              index: this.reps,
              durationMs: Math.round(duration),
              depthAngle: Math.round(elbow),
              completedAtMs: ts,
            };
            this.flash = { cue: 'REP_COUNTED', until: ts + cfg.repFlashMs };
          } else {
            this.flash = { cue: 'TOO_FAST', until: ts + cfg.repFlashMs };
          }
          this.resetCycle('TOP');
        } else if (elbow >= cfg.downAngle + cfg.riseDelta) {
          this.state = 'ASCENDING';
        }
        break;
      }
      case 'ASCENDING': {
        if (elbow >= cfg.upAngle) {
          const duration = this.repStartAt === null ? 0 : ts - this.repStartAt;
          if (this.bottomAt !== null && duration >= cfg.minRepMs) {
            this.reps += 1;
            repCounted = true;
            this.lastRep = {
              index: this.reps,
              durationMs: Math.round(duration),
              depthAngle: Math.round(elbow),
              completedAtMs: ts,
            };
            this.flash = { cue: 'REP_COUNTED', until: ts + cfg.repFlashMs };
          } else {
            this.flash = { cue: 'TOO_FAST', until: ts + cfg.repFlashMs };
          }
          this.resetCycle('TOP');
        } else if (elbow <= cfg.downAngle) {
          // Double dip: require the bottom again, but this is still one rep.
          this.state = 'DESCENDING';
          this.bottomStartAt = ts;
          this.bottomAt = null;
        }
        break;
      }
    }

    const cue = this.cueFor(ts);

    return {
      state: this.state,
      poseValid: true,
      reps: this.reps,
      repCounted,
      cue,
      analysis,
      lastRep: this.lastRep,
      elbowAngle: elbow,
    };
  }
}

export function createPushupEngine(config?: Partial<PushupConfig>): PushupEngine {
  return new PushupEngine(config);
}
