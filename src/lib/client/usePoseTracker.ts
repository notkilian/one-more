'use client';

import { useCallback, useEffect, useRef, useState, type RefObject } from 'react';
import type { NormalizedLandmark, PoseLandmarker } from '@mediapipe/tasks-vision';
import { clearPoseOverlay, drawPoseOverlay } from '@/lib/client/poseOverlay';
import { PushupEngine, type CompletedRep, type Cue } from '@/lib/pushup';

export interface TrackerFeedback {
  cue: Cue;
  angle: number | null;
}

/**
 * How the tracker treats the current frame:
 * - `off`: skip pose detection.
 * - `overlay`: detect and draw the skeleton only (a dialog covers the stage).
 * - `live`: detect, draw, update cues and count reps.
 */
export type TrackerMode = 'off' | 'overlay' | 'live';

/**
 * A detected rep is only counted when `onRep` returns `counted`.
 * Return `ignored` when the rep must not count (wrong stage, paused, ...).
 */
export type RepDecision = 'counted' | 'ignored';

/** Cue shown before the first pose frame arrives. */
export const STEP_INTO_FRAME_CUE: Cue = { code: 'WAITING_TOP', text: 'Step into frame', tone: 'neutral' };

export interface PoseTracker {
  /** Attach to the overlay `<canvas>`. */
  canvasRef: RefObject<HTMLCanvasElement | null>;
  /** Attach to the camera `<video>`; re-attaches a live stream when the element remounts. */
  setVideoRef: (element: HTMLVideoElement | null) => void;
  cameraLive: boolean;
  cameraBusy: boolean;
  cameraError: string | null;
  cameraNotice: string | null;
  switching: boolean;
  mirror: boolean;
  soundOn: boolean;
  feedback: TrackerFeedback | null;
  /** Requests the camera and loads the pose model. Resolves true when the stream is live. */
  startCamera: () => Promise<boolean>;
  switchCamera: () => Promise<void>;
  stopCamera: () => void;
  /** Clears the rep state machine and the current cue. Reps already counted by the caller stay. */
  resetEngine: () => void;
  playTone: (freq: number, duration: number, volume?: number, delay?: number, type?: OscillatorType) => void;
  playSuccess: () => void;
  toggleSound: () => void;
}

function describeCameraError(error: unknown): string {
  const name = (error as { name?: string } | null)?.name ?? '';
  if (name === 'NotAllowedError' || name === 'SecurityError') {
    return 'Camera access is blocked. Allow camera access for this page in your browser settings, then try again.';
  }
  if (name === 'NotFoundError' || name === 'OverconstrainedError') {
    return 'No camera was found on this device. Connect a webcam or open OneMore on your phone.';
  }
  if (name === 'NotReadableError' || name === 'AbortError') {
    return 'The camera is already in use by another app. Close that app and try again.';
  }
  return 'The camera could not be started. Check browser permissions and try again.';
}

function cameraConstraints(facing: 'environment' | 'user'): MediaStreamConstraints {
  return {
    audio: false,
    video: {
      facingMode: { ideal: facing },
      width: { ideal: 1280 },
      height: { ideal: 720 },
    },
  };
}

/**
 * Shared camera + MediaPipe pose + push-up counting loop.
 *
 * The caller owns the stage machine and decides through `getMode` when frames
 * are processed and through `onRep` whether a detected rep counts. Camera
 * frames never leave the browser; only counted reps are reported back.
 */
export function usePoseTracker({
  getMode,
  onRep,
}: {
  getMode: () => TrackerMode;
  onRep: (rep: CompletedRep | null) => RepDecision;
}): PoseTracker {
  const [cameraLive, setCameraLive] = useState(false);
  const cameraLiveRef = useRef(false);
  const [modelReady, setModelReady] = useState(false);
  const [cameraBusy, setCameraBusy] = useState(false);
  const cameraBusyRef = useRef(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [cameraNotice, setCameraNotice] = useState<string | null>(null);
  const [switching, setSwitching] = useState(false);
  const [facing, setFacing] = useState<'environment' | 'user'>('environment');
  const facingRef = useRef<'environment' | 'user'>('environment');
  facingRef.current = facing;
  const [mirror, setMirror] = useState(false);
  const [feedback, setFeedback] = useState<TrackerFeedback | null>(null);
  const [soundOn, setSoundOn] = useState(true);
  const soundRef = useRef(true);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const detectorRef = useRef<PoseLandmarker | null>(null);
  const engineRef = useRef<PushupEngine | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const mountedRef = useRef(true);
  const getModeRef = useRef(getMode);
  getModeRef.current = getMode;
  const onRepRef = useRef(onRep);
  onRepRef.current = onRep;

  // ---------- lifecycle ----------

  const stopCamera = useCallback(() => {
    const stream = streamRef.current;
    if (stream) {
      for (const track of stream.getTracks()) track.stop();
      streamRef.current = null;
    }
    const video = videoRef.current;
    if (video) video.srcObject = null;
    clearPoseOverlay(canvasRef.current);
    cameraLiveRef.current = false;
    if (mountedRef.current) setCameraLive(false);
  }, []);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      const stream = streamRef.current;
      if (stream) for (const track of stream.getTracks()) track.stop();
      streamRef.current = null;
      try {
        detectorRef.current?.close();
      } catch {
        // already closed
      }
      detectorRef.current = null;
      try {
        void audioCtxRef.current?.close();
      } catch {
        // already closed
      }
    };
  }, []);

  // Callback ref: attaches a live stream when the <video> element mounts or
  // remounts (for example after a result screen or the camera was stopped).
  const setVideoRef = useCallback((element: HTMLVideoElement | null) => {
    videoRef.current = element;
    const stream = streamRef.current;
    if (element && stream && element.srcObject !== stream) {
      element.srcObject = stream;
      void element.play().catch(() => undefined);
    }
  }, []);

  useEffect(() => {
    try {
      if (window.localStorage.getItem('onemore_sound') === '0') {
        setSoundOn(false);
        soundRef.current = false;
      }
    } catch {
      // ignore
    }
  }, []);

  // ---------- sound ----------

  const playTone = useCallback((freq: number, duration: number, volume = 0.05, delay = 0, type: OscillatorType = 'sine') => {
    if (!soundRef.current) return;
    try {
      const AudioCtor =
        window.AudioContext ??
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtor) return;
      if (!audioCtxRef.current) audioCtxRef.current = new AudioCtor();
      const ctx = audioCtxRef.current;
      if (ctx.state === 'suspended') void ctx.resume();
      const start = ctx.currentTime + delay;
      const oscillator = ctx.createOscillator();
      const gain = ctx.createGain();
      oscillator.type = type;
      oscillator.frequency.setValueAtTime(freq, start);
      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.exponentialRampToValueAtTime(volume, start + 0.012);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + duration);
      oscillator.connect(gain).connect(ctx.destination);
      oscillator.start(start);
      oscillator.stop(start + duration + 0.03);
    } catch {
      // Sound is optional; ignore audio device errors.
    }
  }, []);

  const playRep = useCallback(() => playTone(880, 0.09, 0.05), [playTone]);
  const playSuccess = useCallback(() => {
    playTone(523.25, 0.16, 0.06, 0, 'triangle');
    playTone(659.25, 0.16, 0.06, 0.13, 'triangle');
    playTone(783.99, 0.2, 0.06, 0.26, 'triangle');
    playTone(1046.5, 0.34, 0.07, 0.4, 'triangle');
  }, [playTone]);

  const toggleSound = useCallback(() => {
    setSoundOn((previous) => {
      const next = !previous;
      soundRef.current = next;
      try {
        window.localStorage.setItem('onemore_sound', next ? '1' : '0');
      } catch {
        // ignore
      }
      if (next) playTone(880, 0.05, 0.04);
      return next;
    });
  }, [playTone]);

  // ---------- camera + pose model ----------

  const loadDetector = useCallback(async () => {
    if (detectorRef.current) {
      setModelReady(true);
      return;
    }
    const { FilesetResolver, PoseLandmarker } = await import('@mediapipe/tasks-vision');
    const vision = await FilesetResolver.forVisionTasks('/wasm');
    const makeOptions = (delegate: 'GPU' | 'CPU') => ({
      baseOptions: { modelAssetPath: '/models/pose_landmarker_lite.task', delegate },
      runningMode: 'VIDEO' as const,
      numPoses: 1,
      minPoseDetectionConfidence: 0.5,
      minPosePresenceConfidence: 0.5,
      minTrackingConfidence: 0.5,
    });
    let detector: PoseLandmarker;
    try {
      detector = await PoseLandmarker.createFromOptions(vision, makeOptions('GPU'));
    } catch {
      detector = await PoseLandmarker.createFromOptions(vision, makeOptions('CPU'));
    }
    if (!mountedRef.current) {
      // Unmounted while the model was loading: release it instead of leaking it.
      try {
        detector.close();
      } catch {
        // already closed
      }
      return;
    }
    detectorRef.current = detector;
    setModelReady(true);
  }, []);

  const startCamera = useCallback(async (): Promise<boolean> => {
    if (cameraBusyRef.current) return false;
    setCameraError(null);
    setCameraNotice(null);
    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
      setCameraError('This browser or connection cannot open a camera. Use HTTPS (or localhost) and a current browser.');
      return false;
    }
    cameraBusyRef.current = true;
    setCameraBusy(true);
    let pendingStream: MediaStream | null = null;
    try {
      pendingStream = await navigator.mediaDevices.getUserMedia(cameraConstraints(facingRef.current));
      if (!mountedRef.current) {
        pendingStream.getTracks().forEach((track) => track.stop());
        return false;
      }
      streamRef.current = pendingStream;
      const video = videoRef.current;
      if (video) {
        video.srcObject = pendingStream;
        void video.play().catch(() => undefined);
      }
      const track = pendingStream.getVideoTracks()[0];
      const actual = track?.getSettings?.().facingMode;
      setMirror(actual ? actual === 'user' : facingRef.current === 'user');
      cameraLiveRef.current = true;
      setCameraLive(true);

      await loadDetector();
      if (!mountedRef.current) return false;

      engineRef.current = new PushupEngine();
      setFeedback(null);
      return true;
    } catch (error) {
      if (pendingStream) {
        pendingStream.getTracks().forEach((track) => track.stop());
        if (streamRef.current === pendingStream) streamRef.current = null;
      }
      if (!mountedRef.current) return false;
      stopCamera();
      setCameraError(describeCameraError(error));
      return false;
    } finally {
      cameraBusyRef.current = false;
      if (mountedRef.current) setCameraBusy(false);
    }
  }, [loadDetector, stopCamera]);

  const switchCamera = useCallback(async () => {
    if (switching || !cameraLiveRef.current) return;
    const next = facing === 'user' ? 'environment' : 'user';
    setSwitching(true);
    setCameraNotice(null);
    try {
      const nextStream = await navigator.mediaDevices.getUserMedia(cameraConstraints(next));
      if (!mountedRef.current) {
        nextStream.getTracks().forEach((track) => track.stop());
        return;
      }
      const previous = streamRef.current;
      streamRef.current = nextStream;
      const video = videoRef.current;
      if (video) {
        video.srcObject = nextStream;
        void video.play().catch(() => undefined);
      }
      previous?.getTracks().forEach((track) => track.stop());
      const track = nextStream.getVideoTracks()[0];
      const actual = track?.getSettings?.().facingMode;
      setMirror(actual ? actual === 'user' : next === 'user');
      setFacing(next);
      engineRef.current = new PushupEngine();
      setFeedback(null);
    } catch {
      if (mountedRef.current) setCameraNotice('Could not switch camera. Check that the other camera is free and try again.');
    } finally {
      if (mountedRef.current) setSwitching(false);
    }
  }, [facing, switching]);

  // Pose detection + overlay loop.
  useEffect(() => {
    if (!cameraLive || !modelReady) return;
    let cancelled = false;
    let raf = 0;
    let lastVideoTime = -1;
    let lastCueKey = '';
    let lastUiAt = 0;

    const loop = () => {
      if (cancelled) return;
      raf = window.requestAnimationFrame(loop);
      const mode = getModeRef.current();
      if (mode === 'off') return;

      const video = videoRef.current;
      const detector = detectorRef.current;
      const canvas = canvasRef.current;
      if (!video || !detector || !canvas || video.readyState < 2) return;
      if (video.currentTime === lastVideoTime) return;
      lastVideoTime = video.currentTime;

      const ts = performance.now();
      let landmarks: NormalizedLandmark[] | null = null;
      try {
        const detection = detector.detectForVideo(video, ts);
        landmarks = detection.landmarks?.[0] ?? null;
      } catch {
        return;
      }
      drawPoseOverlay(canvas, video, landmarks);

      if (mode !== 'live') return;
      const engine = engineRef.current;
      if (!engine) return;
      const output = engine.process({
        landmarks: landmarks ?? [],
        timestampMs: ts,
        aspectRatio: video.videoWidth > 0 && video.videoHeight > 0 ? video.videoWidth / video.videoHeight : 1,
      });
      const rounded = output.elbowAngle == null ? null : Math.round(output.elbowAngle);
      const cueKey = output.cue.code;
      if (cueKey !== lastCueKey || ts - lastUiAt > 150) {
        lastCueKey = cueKey;
        lastUiAt = ts;
        if (mountedRef.current) setFeedback({ cue: output.cue, angle: rounded });
      }
      if (output.repCounted) {
        const decision = onRepRef.current(output.lastRep);
        if (decision === 'counted') playRep();
      }
    };

    raf = window.requestAnimationFrame(loop);
    return () => {
      cancelled = true;
      window.cancelAnimationFrame(raf);
    };
  }, [cameraLive, modelReady, playRep]);

  const resetEngine = useCallback(() => {
    engineRef.current = new PushupEngine();
    setFeedback(null);
  }, []);

  return {
    canvasRef,
    setVideoRef,
    cameraLive,
    cameraBusy,
    cameraError,
    cameraNotice,
    switching,
    mirror,
    soundOn,
    feedback,
    startCamera,
    switchCamera,
    stopCamera,
    resetEngine,
    playTone,
    playSuccess,
    toggleSound,
  };
}
