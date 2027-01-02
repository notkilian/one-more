import { describe, expect, it } from 'vitest';
import {
  PushupEngine,
  analyzePose,
  angleAt,
  type PoseFrame,
  type PoseLandmark,
} from '@/lib/pushup';


const EMPTY: PoseLandmark = { x: 0, y: 0, visibility: 0 };

/** Side-view synthetic pose. Shoulder/wrist are vertical, elbow bends sideways. */
function makeLandmarks(elbowAngleDeg: number, opts: { visibility?: number; wristAbove?: boolean; tiltHip?: boolean } = {}): PoseLandmark[] {
  const landmarks: PoseLandmark[] = Array.from({ length: 33 }, () => ({ ...EMPTY }));
  const vis = opts.visibility ?? 0.99;
  const shoulder = { x: 0.5, y: 0.45, visibility: vis };
  const wrist = { x: 0.5, y: opts.wristAbove ? 0.3 : 0.75, visibility: vis };
  const halfLength = Math.hypot(wrist.x - shoulder.x, wrist.y - shoulder.y) / 2;
  const halfAngle = ((Math.min(elbowAngleDeg, 179.5) / 2) * Math.PI) / 180;
  const offset = halfLength / Math.tan(halfAngle);
  const elbow = { x: 0.5 - offset, y: 0.6, visibility: vis };
  const hip = { x: 0.72, y: opts.tiltHip ? 0.76 : 0.47, visibility: vis };
  const ankle = { x: 0.9, y: opts.tiltHip ? 0.52 : 0.5, visibility: vis };

  landmarks[11] = shoulder;
  landmarks[13] = elbow;
  landmarks[15] = wrist;
  landmarks[23] = hip;
  landmarks[27] = ankle;
  // Right side is visible but weaker so the detector consistently picks left.
  landmarks[12] = { ...shoulder, visibility: vis * 0.6 };
  landmarks[14] = { ...elbow, visibility: vis * 0.6 };
  landmarks[16] = { ...wrist, visibility: vis * 0.6 };
  landmarks[24] = { ...hip, visibility: vis * 0.6 };
  landmarks[28] = { ...ankle, visibility: vis * 0.6 };
  return landmarks;
}

/** Convert square (short-side) landmarks into normalised coordinates of a frame with the given aspect ratio. */
function forAspect(landmarks: PoseLandmark[], aspect: number): PoseLandmark[] {
  return landmarks.map((p) => (aspect >= 1 ? { ...p, x: p.x / aspect } : { ...p, y: p.y * aspect }));
}

function ramp(from: number, to: number, startMs: number, durationMs: number, stepMs = 40): PoseFrame[] {
  const frames: PoseFrame[] = [];
  const steps = Math.max(1, Math.round(durationMs / stepMs));
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    frames.push({
      landmarks: makeLandmarks(from + (to - from) * t),
      timestampMs: startMs + i * stepMs,
    });
  }
  return frames;
}

function hold(angle: number, startMs: number, durationMs: number, stepMs = 40): PoseFrame[] {
  const frames: PoseFrame[] = [];
  for (let t = 0; t <= durationMs; t += stepMs) {
    frames.push({ landmarks: makeLandmarks(angle), timestampMs: startMs + t });
  }
  return frames;
}

function repFrames(startMs: number, opts: { top?: number; bottom?: number; downMs?: number; bottomHoldMs?: number; upMs?: number } = {}): PoseFrame[] {
  const top = opts.top ?? 170;
  const bottom = opts.bottom ?? 75;
  const downMs = opts.downMs ?? 400;
  const bottomHoldMs = opts.bottomHoldMs ?? 120;
  const upMs = opts.upMs ?? 400;
  let t = startMs;
  const frames: PoseFrame[] = [];
  frames.push(...hold(top, t, 120));
  t += 160;
  frames.push(...ramp(top, bottom, t, downMs));
  t += downMs + 40;
  frames.push(...hold(bottom, t, bottomHoldMs));
  t += bottomHoldMs + 40;
  frames.push(...ramp(bottom, top, t, upMs));
  t += upMs + 40;
  frames.push(...hold(top, t, 200));
  return frames;
}

describe('push-up pose analysis', () => {
  it('computes elbow angles', () => {
    const a = { x: 0, y: 1 };
    const b = { x: 0, y: 0 };
    const c = { x: 1, y: 0 };
    expect(angleAt(a, b, c)).toBeCloseTo(90, 5);
    expect(angleAt({ x: 0, y: 1 }, b, { x: 0, y: 1 })).toBeCloseTo(0, 5);
    expect(angleAt({ x: 0, y: 1 }, b, { x: 0, y: -1 })).toBeCloseTo(180, 5);
  });

  it('accepts a well-framed plank with visible landmarks', () => {
    const a = analyzePose(makeLandmarks(170));
    expect(a.status).toBe('OK');
    expect(a.side).toBe('left');
    expect(a.elbowAngle).toBeGreaterThan(160);
    expect(a.torsoAngle).toBeLessThan(15);
  });

  it('reports position not detected when the pose is missing or hidden', () => {
    expect(analyzePose([]).status).toBe('NO_POSE');
    expect(analyzePose(null as unknown as PoseLandmark[]).status).toBe('NO_POSE');
    expect(analyzePose(makeLandmarks(170, { visibility: 0.2 })).status).toBe('NO_POSE');
  });

  it('asks the user to move back when too close and closer when too far', () => {
    const close = makeLandmarks(170);
    close[11] = { ...close[11], x: 0.005 };
    expect(analyzePose(close).status).toBe('TOO_CLOSE');

    const far = makeLandmarks(170).map((p) => ({
      ...p,
      x: 0.5 + (p.x - 0.5) * 0.3,
      y: 0.5 + (p.y - 0.5) * 0.3,
    }));
    expect(analyzePose(far).status).toBe('TOO_FAR');
  });

  it('rejects a piked body or hands above the shoulders', () => {
    expect(analyzePose(makeLandmarks(170, { tiltHip: true })).status).toBe('BAD_BODY');
    expect(analyzePose(makeLandmarks(170, { wristAbove: true })).status).toBe('BAD_BODY');
  });

  it('falls back to the right side when the left side is hidden', () => {
    const landmarks = makeLandmarks(170, { visibility: 0.2 });
    // Boost only the right-side landmarks.
    for (const i of [12, 14, 16, 24, 28]) landmarks[i] = { ...landmarks[i], visibility: 0.95 };
    const analysis = analyzePose(landmarks);
    expect(analysis.status).toBe('OK');
    expect(analysis.side).toBe('right');
  });
});

describe('push-up repetition counter', () => {
  it('counts a complete DOWN-UP repetition exactly once', () => {
    const engine = new PushupEngine();
    const frames = repFrames(1000);
    const outputs = frames.map((f) => engine.process(f));
    expect(outputs.some((o) => o.cue.code === 'REP_COUNTED')).toBe(true);
    expect(engine.repCount).toBe(1);
    expect(engine.lastCompletedRep).not.toBeNull();
    expect(engine.lastCompletedRep!.durationMs).toBeGreaterThanOrEqual(650);
    expect(engine.lastCompletedRep!.depthAngle).toBeGreaterThanOrEqual(engine.config.upAngle);
  });

  it('does not count again while the user stays at the top', () => {
    const engine = new PushupEngine();
    repFrames(0).forEach((f) => engine.process(f));
    hold(172, 3000, 1500).forEach((f) => engine.process(f));
    expect(engine.repCount).toBe(1);
  });

  it('counts multiple consecutive repetitions', () => {
    const engine = new PushupEngine();
    const frames = [...repFrames(0), ...repFrames(2500), ...repFrames(5000)];
    frames.sort((a, b) => a.timestampMs - b.timestampMs).forEach((f) => engine.process(f));
    expect(engine.repCount).toBe(3);
  });

  it('ignores half repetitions that turn around before full depth', () => {
    const engine = new PushupEngine();
    // Turns around at 108°, just above the 105° down threshold.
    const frames = [...hold(170, 0, 160), ...ramp(170, 108, 200, 400), ...ramp(108, 170, 660, 400), ...hold(170, 1100, 300)];
    let shallowSeen = false;
    for (const f of frames) {
      const out = engine.process(f);
      if (out.cue.code === 'SHALLOW') shallowSeen = true;
    }
    expect(engine.repCount).toBe(0);
    expect(shallowSeen).toBe(true);
  });

  it('ignores a bounce that does not hold the bottom position', () => {
    const engine = new PushupEngine();
    const frames = [
      ...hold(170, 0, 160),
      ...ramp(170, 70, 200, 360, 30),
      ...ramp(70, 170, 590, 360, 30),
      ...hold(170, 1000, 300),
    ];
    frames.forEach((f) => engine.process(f));
    expect(engine.repCount).toBe(0);
  });

  it('rejects a rep that is completed unrealistically fast', () => {
    const engine = new PushupEngine();
    const frames: PoseFrame[] = [
      { landmarks: makeLandmarks(170), timestampMs: 0 },
      { landmarks: makeLandmarks(170), timestampMs: 30 },
      { landmarks: makeLandmarks(130), timestampMs: 60 },
      { landmarks: makeLandmarks(80), timestampMs: 90 },
      { landmarks: makeLandmarks(80), timestampMs: 120 },
      { landmarks: makeLandmarks(80), timestampMs: 150 },
      { landmarks: makeLandmarks(80), timestampMs: 180 },
      { landmarks: makeLandmarks(80), timestampMs: 210 },
      { landmarks: makeLandmarks(120), timestampMs: 260 },
      { landmarks: makeLandmarks(170), timestampMs: 310 },
      { landmarks: makeLandmarks(170), timestampMs: 340 },
    ];
    const outputs = frames.map((f) => engine.process(f));
    expect(engine.repCount).toBe(0);
    expect(outputs.some((o) => o.cue.code === 'TOO_FAST')).toBe(true);
  });

  it('never counts when the pose disappears during a rep', () => {
    const engine = new PushupEngine();
    const frames: PoseFrame[] = [
      ...hold(170, 0, 160),
      ...ramp(170, 75, 200, 400),
      { landmarks: [], timestampMs: 700 },
      { landmarks: [], timestampMs: 800 },
      { landmarks: [], timestampMs: 900 },
      ...ramp(75, 170, 1000, 400),
      ...hold(170, 1500, 300),
    ];
    frames.forEach((f) => engine.process(f));
    expect(engine.repCount).toBe(0);
    // After the pose returns, a fresh full rep can still be counted.
    repFrames(2200).forEach((f) => engine.process(f));
    expect(engine.repCount).toBe(1);
  });

  it('requires a clear top position before the first rep', () => {
    const engine = new PushupEngine();
    // Starts bent, rises to top, then does one full repetition.
    const frames = [...hold(80, 0, 300), ...ramp(80, 170, 340, 400), ...repFrames(1300)];
    frames.forEach((f) => engine.process(f));
    expect(engine.repCount).toBe(1);
  });

  it('does not count unstable body positions', () => {
    const engine = new PushupEngine();
    const frames: PoseFrame[] = [];
    for (let t = 0; t <= 160; t += 40) frames.push({ landmarks: makeLandmarks(170), timestampMs: t });
    for (let t = 200; t <= 600; t += 40) frames.push({ landmarks: makeLandmarks(75, { tiltHip: true }), timestampMs: t });
    for (let t = 640; t <= 1000; t += 40) frames.push({ landmarks: makeLandmarks(170), timestampMs: t });
    frames.forEach((f) => engine.process(f));
    expect(engine.repCount).toBe(0);
  });

  it('resets without losing counted reps', () => {
    const engine = new PushupEngine();
    repFrames(0).forEach((f) => engine.process(f));
    expect(engine.repCount).toBe(1);
    engine.reset();
    expect(engine.repCount).toBe(0);
    expect(engine.lastCompletedRep).toBeNull();
  });

  it('keeps a rep when a short framing glitch interrupts it', () => {
    const engine = new PushupEngine();
    // A valid rep with a 360 ms TOO_FAR phase while holding the bottom.
    const glitch = hold(75, 720, 360).map((f) => ({
      landmarks: f.landmarks.map((p) => ({
        ...p,
        x: 0.5 + (p.x - 0.5) * 0.3,
        y: 0.5 + (p.y - 0.5) * 0.3,
      })),
      timestampMs: f.timestampMs,
    }));
    const frames = [
      ...hold(170, 0, 160),
      ...ramp(170, 75, 200, 400),
      ...hold(75, 640, 60),
      ...glitch,
      ...hold(75, 1120, 120),
      ...ramp(75, 170, 1280, 400),
      ...hold(170, 1720, 200),
    ];
    const results = frames.map((f) => ({ f, out: engine.process(f) }));
    expect(engine.repCount).toBe(1);
    // The glitch is tolerated without replacing the movement cue at first.
    expect(results.find((r) => r.f.timestampMs === 760)!.out.cue.code).toBe('BOTTOM');
    // Once the problem persists, the corrective cue appears.
    expect(results.find((r) => r.f.timestampMs === 1080)!.out.cue.code).toBe('TOO_FAR');
  });

  it('keeps a rep when one lost frame follows a longer framing glitch', () => {
    const engine = new PushupEngine();
    const far = hold(75, 720, 360).map((f) => ({
      landmarks: f.landmarks.map((p) => ({
        ...p,
        x: 0.5 + (p.x - 0.5) * 0.3,
        y: 0.5 + (p.y - 0.5) * 0.3,
      })),
      timestampMs: f.timestampMs,
    }));
    const frames = [
      ...hold(170, 0, 160),
      ...ramp(170, 75, 200, 400),
      ...hold(75, 640, 60),
      ...far,
      { landmarks: [], timestampMs: 1120 },
      ...hold(75, 1160, 100),
      ...ramp(75, 170, 1280, 400),
      ...hold(170, 1720, 200),
    ];
    frames.forEach((f) => engine.process(f));
    expect(engine.repCount).toBe(1);
  });

  it('does not replace the movement cue for a single bad frame', () => {
    const engine = new PushupEngine();
    hold(170, 0, 200).forEach((f) => engine.process(f));
    const far = {
      landmarks: makeLandmarks(170).map((p) => ({
        ...p,
        x: 0.5 + (p.x - 0.5) * 0.3,
        y: 0.5 + (p.y - 0.5) * 0.3,
      })),
      timestampMs: 240,
    };
    expect(engine.process(far).cue.code).toBe('TOP');
    expect(engine.process({ ...far, timestampMs: 600 }).cue.code).toBe('TOO_FAR');
  });

  it('drops a rep after a long body problem', () => {
    const engine = new PushupEngine();
    const frames = [
      ...hold(170, 0, 160),
      ...ramp(170, 75, 200, 400),
      ...hold(75, 640, 120),
      ...hold(75, 760, 1200).map((f) => ({ ...f, landmarks: makeLandmarks(75, { tiltHip: true }) })),
      ...ramp(75, 170, 2000, 400),
      ...hold(170, 2440, 200),
    ];
    frames.forEach((f) => engine.process(f));
    expect(engine.repCount).toBe(0);
  });
});

describe('push-up pose analysis with camera aspect ratio', () => {
  it('measures the same elbow angle in a wide frame as in a square one', () => {
    const aspect = 16 / 9;
    const square = makeLandmarks(120);
    const wide = forAspect(square, aspect);
    expect(analyzePose(wide, undefined, aspect).elbowAngle!).toBeCloseTo(analyzePose(square).elbowAngle!, 1);
  });

  it('handles a portrait frame', () => {
    const aspect = 9 / 16;
    const square = makeLandmarks(120);
    const portrait = forAspect(square, aspect);
    expect(analyzePose(portrait, undefined, aspect).elbowAngle!).toBeCloseTo(analyzePose(square).elbowAngle!, 1);

    const engine = new PushupEngine();
    repFrames(0)
      .map((f) => ({ ...f, landmarks: forAspect(f.landmarks, aspect), aspectRatio: aspect }))
      .forEach((f) => engine.process(f));
    expect(engine.repCount).toBe(1);
  });

  it('counts a rep in a wide frame using the corrected elbow angle', () => {
    const aspect = 16 / 9;
    const engine = new PushupEngine();
    const frames = repFrames(0).map((f) => ({ ...f, landmarks: forAspect(f.landmarks, aspect), aspectRatio: aspect }));
    frames.forEach((f) => engine.process(f));
    expect(engine.repCount).toBe(1);

    // Without the aspect ratio the same landmarks read as a shallow bend.
    const uncorrected = new PushupEngine();
    repFrames(0)
      .map((f) => ({ ...f, landmarks: forAspect(f.landmarks, aspect) }))
      .forEach((f) => uncorrected.process(f));
    expect(uncorrected.repCount).toBe(0);
  });
});
