'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import type { NormalizedLandmark, PoseLandmarker } from '@mediapipe/tasks-vision';
import { ArrowLeftIcon, CameraIcon, CameraSwitchIcon, CheckIcon, LockIcon, PauseIcon, SoundOffIcon, SoundOnIcon, WifiOffIcon } from '@/components/Icons';
import { CountdownDisplay } from '@/components/Countdown';
import { clearPoseOverlay, drawPoseOverlay } from '@/lib/client/poseOverlay';
import { postPendingSet, removePendingSet, upsertPendingSet, type PendingSet } from '@/lib/client/pending';
import { useServerClock } from '@/lib/client/useServerClock';
import { PushupEngine, type CompletedRep, type Cue } from '@/lib/pushup';
import type { TrainingResultDTO, TrainingSessionDTO } from '@/lib/types';

type Stage =
  | 'setup'
  | 'starting'
  | 'calibrate'
  | 'calibration-done'
  | 'ready'
  | 'training'
  | 'syncing'
  | 'pending-sync'
  | 'success'
  | 'result';

type SubmitReason = 'target' | 'finish' | 'discard';

interface Feedback {
  cue: Cue;
  angle: number | null;
}

export interface TrainingArenaProps {
  userId: string;
  calibratedAt: number | null;
  serverNow: number;
  year: number;
  day: number;
  target: number;
  daysInYear: number;
  nextTarget: number | null;
  deadlineAt: number;
  initialCompleted: number;
  initialRemaining: number;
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

export function TrainingArena({
  userId,
  calibratedAt,
  serverNow,
  year,
  day,
  target,
  nextTarget,
  deadlineAt,
  initialCompleted,
  initialRemaining,
}: TrainingArenaProps) {
  const router = useRouter();
  const clock = useServerClock(serverNow);
  const clockRef = useRef<number | null>(serverNow);
  clockRef.current = clock.now;

  const [stage, setStage] = useState<Stage>('setup');
  const stageRef = useRef<Stage>('setup');
  const setStageSafe = useCallback((next: Stage) => {
    stageRef.current = next;
    setStage(next);
  }, []);

  const [paused, setPaused] = useState(false);
  const pausedRef = useRef(false);
  const calibrationDetectedRef = useRef(false);
  const calibratedRef = useRef(calibratedAt != null);
  const [calibrationSaving, setCalibrationSaving] = useState(false);
  const [calibrationError, setCalibrationError] = useState<string | null>(null);

  const [cameraLive, setCameraLive] = useState(false);
  const cameraLiveRef = useRef(false);
  const [modelReady, setModelReady] = useState(false);
  const [cameraBusy, setCameraBusy] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [cameraNotice, setCameraNotice] = useState<string | null>(null);
  const [switching, setSwitching] = useState(false);
  const [facing, setFacing] = useState<'environment' | 'user'>('environment');
  const [mirror, setMirror] = useState(false);
  const [feedback, setFeedback] = useState<Feedback | null>(null);

  const [dayBase, setDayBase] = useState(initialCompleted);
  useEffect(() => {
    setDayBase(initialCompleted);
  }, [initialCompleted]);

  const [reps, setReps] = useState(0);
  const repsRef = useRef(0);
  const durationsRef = useRef<number[]>([]);
  const [session, setSession] = useState<TrainingSessionDTO | null>(null);
  const sessionRef = useRef<TrainingSessionDTO | null>(null);
  const [starting, setStarting] = useState(false);
  const [startError, setStartError] = useState<string | null>(null);

  const [result, setResult] = useState<TrainingResultDTO | null>(null);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [pendingItem, setPendingItem] = useState<PendingSet | null>(null);
  const pendingItemRef = useRef<PendingSet | null>(null);
  pendingItemRef.current = pendingItem;
  const [pendingBusy, setPendingBusy] = useState(false);
  const [pendingMessage, setPendingMessage] = useState('');
  const [cancelOpen, setCancelOpen] = useState(false);
  const cancelOpenRef = useRef(false);
  const cancelDialogRef = useRef<HTMLDivElement | null>(null);
  const cancelReturnFocusRef = useRef<Element | null>(null);

  const [soundOn, setSoundOn] = useState(true);
  const soundRef = useRef(true);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const detectorRef = useRef<PoseLandmarker | null>(null);
  const engineRef = useRef<PushupEngine | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const submittingRef = useRef(false);
  const mountedRef = useRef(true);
  const submitSetRef = useRef<((reason: SubmitReason) => Promise<void>) | null>(null);

  const deadline = session?.deadlineAt ?? deadlineAt;
  const remainingMs = clock.now == null ? null : Math.max(0, deadline - clock.now);
  const deadlinePassed = remainingMs === 0;
  const dailyCompleted = result ? result.progress.completed : session ? session.completed + reps : dayBase;
  const sessionRemaining = session ? Math.max(0, session.remaining - reps) : Math.max(0, target - dailyCompleted);
  const liveFeedback = feedback ?? { cue: { code: 'WAITING_TOP', text: 'Step into frame', tone: 'neutral' } as Cue, angle: null };

  // ---------- lifecycle ----------

  const stopStream = useCallback(() => {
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

  // Re-attach the live stream if the <video> element remounts after a result screen.
  useEffect(() => {
    const video = videoRef.current;
    const stream = streamRef.current;
    if (video && stream && video.srcObject !== stream) {
      video.srcObject = stream;
      void video.play().catch(() => undefined);
    }
  }, [stage, cameraLive]);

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

  function toggleSound() {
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
  }

  // ---------- session helpers ----------

  const resetSetLocal = useCallback(() => {
    sessionRef.current = null;
    setSession(null);
    repsRef.current = 0;
    durationsRef.current = [];
    setReps(0);
    submittingRef.current = false;
    pausedRef.current = false;
    setPaused(false);
    cancelOpenRef.current = false;
    setCancelOpen(false);
    setSubmitError(null);
    setStartError(null);
    setPendingItem(null);
    engineRef.current = new PushupEngine();
  }, []);

  const handleSyncedResult = useCallback(
    (res: TrainingResultDTO, _item: PendingSet) => {
      setResult(res);
      setDayBase(res.progress.completed);
      setPendingItem(null);
      if (!res.accepted) {
        if (res.outcome === 'CANCELLED') {
          resetSetLocal();
          setFeedback(null);
          setStageSafe('ready');
          return;
        }
        if (res.outcome === 'EXPIRED' || res.outcome === 'ALREADY_COMPLETED' || res.user?.status !== 'ACTIVE') {
          stopStream();
        }
        setStageSafe('result');
        router.refresh();
        return;
      }
      if (res.progress.status === 'COMPLETED') {
        stopStream();
        setStageSafe('success');
        playSuccess();
        router.refresh();
        return;
      }
      // Partial set accepted: keep the camera running so another set can start.
      setStageSafe('result');
      router.refresh();
    },
    [playSuccess, resetSetLocal, router, setStageSafe, stopStream],
  );

  const handleSubmit = useCallback(
    async (reason: SubmitReason) => {
      if (submittingRef.current) return;
      const activeSession = sessionRef.current;
      if (!activeSession) return;
      submittingRef.current = true;
      pausedRef.current = true;
      setPaused(true);
      cancelOpenRef.current = false;
      setCancelOpen(false);

      const counted = reason === 'discard' ? 0 : repsRef.current;
      const durations = reason === 'discard' ? [] : durationsRef.current.slice(0, counted);
      const item: PendingSet = {
        sessionId: activeSession.sessionId,
        userId,
        reps: counted,
        durationsMs: durations,
        target: activeSession.target,
        day: activeSession.challengeDay,
        deadlineAt: activeSession.deadlineAt,
        queuedAt: Date.now(),
      };
      upsertPendingSet(item);
      setStartError(null);
      setSubmitError(null);
      setPendingMessage('');
      setStageSafe('syncing');

      const outcome = await postPendingSet(item);
      if (!mountedRef.current) {
        submittingRef.current = false;
        return;
      }

      if (outcome.kind === 'retry') {
        submittingRef.current = false;
        setPendingItem(item);
        setPendingMessage(outcome.message);
        setStageSafe('pending-sync');
        return;
      }

      submittingRef.current = false;
      removePendingSet(item.sessionId);

      if (outcome.kind === 'rejected') {
        setResult(null);
        setSubmitError(outcome.message);
        setStageSafe('result');
        return;
      }

      handleSyncedResult(outcome.result, item);
    },
    [handleSyncedResult, setStageSafe, userId],
  );

  useEffect(() => {
    submitSetRef.current = handleSubmit;
  }, [handleSubmit]);

  const retryPending = useCallback(async () => {
    const item = pendingItemRef.current;
    if (!item || submittingRef.current) return;
    if (typeof navigator !== 'undefined' && navigator.onLine === false) return;
    submittingRef.current = true;
    setPendingBusy(true);
    const outcome = await postPendingSet(item);
    if (!mountedRef.current) {
      submittingRef.current = false;
      setPendingBusy(false);
      return;
    }
    submittingRef.current = false;
    setPendingBusy(false);
    if (outcome.kind === 'retry') return;
    removePendingSet(item.sessionId);
    if (outcome.kind === 'rejected') {
      setResult(null);
      setSubmitError(outcome.message);
      setPendingItem(null);
      setStageSafe('result');
      return;
    }
    handleSyncedResult(outcome.result, item);
  }, [handleSyncedResult, setStageSafe]);

  useEffect(() => {
    if (stage !== 'pending-sync' || !pendingItem) return;
    const intervalId = window.setInterval(() => void retryPending(), 5000);
    const onOnline = () => void retryPending();
    window.addEventListener('online', onOnline);
    return () => {
      window.clearInterval(intervalId);
      window.removeEventListener('online', onOnline);
    };
  }, [stage, pendingItem, retryPending]);

  // Auto-submit when the deadline arrives mid-set. The server decides expiry.
  useEffect(() => {
    if (stage !== 'training') return;
    const check = () => {
      const now = clockRef.current;
      const activeSession = sessionRef.current;
      if (now != null && activeSession && now >= activeSession.deadlineAt && !submittingRef.current) {
        void submitSetRef.current?.('finish');
      }
    };
    const id = window.setInterval(check, 500);
    return () => window.clearInterval(id);
  }, [stage]);

  // When the deadline passes outside a training set, reload the server state
  // once the server clock is reachable again. A training set is handled by the
  // auto-submit effect above instead.
  const deadlineRefreshRef = useRef<number | null>(null);
  useEffect(() => {
    if (!deadlinePassed || !clock.fresh) return;
    if (deadlineRefreshRef.current === deadline) return;
    if (stage === 'training' || stage === 'syncing' || stage === 'pending-sync' || stage === 'success' || stage === 'result') return;
    deadlineRefreshRef.current = deadline;
    router.refresh();
  }, [deadlinePassed, clock.fresh, deadline, stage, router]);

  // ---------- rep handling ----------

  const handleRepDetected = useCallback(
    (rep: CompletedRep | null) => {
      const currentStage = stageRef.current;
      if (currentStage === 'calibrate') {
        if (calibrationDetectedRef.current) return;
        calibrationDetectedRef.current = true;
        playRep();
        setCalibrationError(null);
        setStageSafe('calibration-done');
        return;
      }
      if (currentStage !== 'training') return;
      const activeSession = sessionRef.current;
      if (!activeSession || submittingRef.current) return;
      if (repsRef.current >= activeSession.remaining) return;
      repsRef.current += 1;
      durationsRef.current.push(rep?.durationMs ?? 1000);
      setReps(repsRef.current);
      playRep();
      try {
        navigator.vibrate?.(25);
      } catch {
        // Vibration is optional.
      }
      if (repsRef.current >= activeSession.remaining) {
        window.setTimeout(() => void submitSetRef.current?.('target'), 0);
      }
    },
    [playRep, setStageSafe],
  );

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
    detectorRef.current = detector;
    if (mountedRef.current) setModelReady(true);
  }, []);

  const enableCamera = useCallback(async () => {
    if (cameraBusy) return;
    setCameraError(null);
    setCameraNotice(null);
    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
      setCameraError('This browser or connection cannot open a camera. Use HTTPS (or localhost) and a current browser.');
      return;
    }
    setCameraBusy(true);
    setStageSafe('starting');
    let pendingStream: MediaStream | null = null;
    try {
      pendingStream = await navigator.mediaDevices.getUserMedia(cameraConstraints(facing));
      if (!mountedRef.current) {
        pendingStream.getTracks().forEach((track) => track.stop());
        return;
      }
      streamRef.current = pendingStream;
      const video = videoRef.current;
      if (video) {
        video.srcObject = pendingStream;
        void video.play().catch(() => undefined);
      }
      const track = pendingStream.getVideoTracks()[0];
      const actual = track?.getSettings?.().facingMode;
      setMirror(actual ? actual === 'user' : facing === 'user');
      cameraLiveRef.current = true;
      setCameraLive(true);

      await loadDetector();
      if (!mountedRef.current) return;

      engineRef.current = new PushupEngine();
      calibrationDetectedRef.current = false;
      pausedRef.current = false;
      setPaused(false);
      setFeedback(null);
      setStageSafe(calibratedRef.current ? 'ready' : 'calibrate');
    } catch (error) {
      if (pendingStream) {
        pendingStream.getTracks().forEach((track) => track.stop());
        if (streamRef.current === pendingStream) streamRef.current = null;
      }
      if (!mountedRef.current) return;
      stopStream();
      setCameraError(describeCameraError(error));
      setStageSafe('setup');
    } finally {
      if (mountedRef.current) setCameraBusy(false);
    }
  }, [cameraBusy, facing, loadDetector, setStageSafe, stopStream]);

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
      const currentStage = stageRef.current;
      const active =
        currentStage === 'calibrate' ||
        currentStage === 'calibration-done' ||
        currentStage === 'ready' ||
        (currentStage === 'training' && !pausedRef.current && !cancelOpenRef.current);
      if (!active) return;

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

      if (currentStage === 'calibration-done' || pausedRef.current || cancelOpenRef.current) return;
      const engine = engineRef.current;
      if (!engine) return;
      const output = engine.process({ landmarks: landmarks ?? [], timestampMs: ts });
      const rounded = output.elbowAngle == null ? null : Math.round(output.elbowAngle);
      const cueKey = output.cue.code;
      if (cueKey !== lastCueKey || ts - lastUiAt > 150) {
        lastCueKey = cueKey;
        lastUiAt = ts;
        if (mountedRef.current) setFeedback({ cue: output.cue, angle: rounded });
      }
      if (output.repCounted) handleRepDetected(output.lastRep);
    };

    raf = window.requestAnimationFrame(loop);
    return () => {
      cancelled = true;
      window.cancelAnimationFrame(raf);
    };
  }, [cameraLive, modelReady, handleRepDetected]);

  // ---------- calibration / start / pause / cancel ----------

  const continueAfterCalibration = useCallback(async () => {
    if (calibrationSaving) return;
    setCalibrationSaving(true);
    setCalibrationError(null);
    try {
      const response = await fetch('/api/me/calibrated', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' });
      const data = (await response.json().catch(() => null)) as { error?: { message?: string } } | null;
      if (!response.ok) {
        setCalibrationError(data?.error?.message ?? 'Could not save the calibration. Try again.');
        return;
      }
      calibratedRef.current = true;
      calibrationDetectedRef.current = false;
      engineRef.current = new PushupEngine();
      pausedRef.current = false;
      setPaused(false);
      setFeedback(null);
      setStageSafe('ready');
    } catch {
      setCalibrationError('Could not reach the server. Check your connection and try again.');
    } finally {
      if (mountedRef.current) setCalibrationSaving(false);
    }
  }, [calibrationSaving, setStageSafe]);

  const startSet = useCallback(async () => {
    if (starting || submittingRef.current) return;
    if (clockRef.current != null && clockRef.current >= deadlineAt) {
      setStartError('The deadline has passed. Go back to Home to sync your status.');
      return;
    }
    setStartError(null);
    setStarting(true);
    try {
      const response = await fetch('/api/training/start', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: '{}',
      });
      const data = (await response.json().catch(() => null)) as (TrainingSessionDTO & { error?: undefined }) | { error?: { message?: string } } | null;
      if (!response.ok || !data || !('sessionId' in data)) {
        setStartError((data as { error?: { message?: string } } | null)?.error?.message ?? 'Could not start the set. Try again.');
        return;
      }
      const sessionData = data as TrainingSessionDTO;
      sessionRef.current = sessionData;
      setSession(sessionData);
      repsRef.current = 0;
      durationsRef.current = [];
      setReps(0);
      engineRef.current = new PushupEngine();
      calibrationDetectedRef.current = false;
      pausedRef.current = false;
      setPaused(false);
      cancelOpenRef.current = false;
      setCancelOpen(false);
      setResult(null);
      setSubmitError(null);
      setPendingItem(null);
      setFeedback(null);
      setDayBase(sessionData.completed);
      setStageSafe('training');
      playTone(1040, 0.05, 0.02);
    } catch {
      setStartError('Could not reach the server. Check your connection and try again.');
    } finally {
      if (mountedRef.current) setStarting(false);
    }
  }, [deadlineAt, playTone, setStageSafe, starting]);

  const changePaused = useCallback((value: boolean) => {
    pausedRef.current = value;
    setPaused(value);
    if (!value) engineRef.current = new PushupEngine();
  }, []);

  const openCancel = useCallback(() => {
    cancelOpenRef.current = true;
    setCancelOpen(true);
  }, []);

  const closeCancel = useCallback(() => {
    cancelOpenRef.current = false;
    setCancelOpen(false);
  }, []);

  useEffect(() => {
    if (!cancelOpen) return;
    cancelReturnFocusRef.current = document.activeElement;
    const dialog = cancelDialogRef.current;
    const focusables = () =>
      Array.from(
        dialog?.querySelectorAll<HTMLElement>(
          'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])',
        ) ?? [],
      );
    const initial = dialog?.querySelector<HTMLElement>('[data-autofocus]') ?? focusables()[0];
    initial?.focus();
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        closeCancel();
        return;
      }
      if (event.key !== 'Tab') return;
      const items = focusables();
      if (items.length === 0) return;
      const first = items[0];
      const last = items[items.length - 1];
      const active = document.activeElement;
      if (event.shiftKey && (active === first || !dialog?.contains(active))) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && (active === last || !dialog?.contains(active))) {
        event.preventDefault();
        first.focus();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('keydown', onKey);
      const previous = cancelReturnFocusRef.current;
      if (previous instanceof HTMLElement && document.contains(previous)) previous.focus();
    };
  }, [cancelOpen, closeCancel]);

  const startAnotherSet = useCallback(() => {
    resetSetLocal();
    setResult(null);
    setFeedback(null);
    setPendingItem(null);
    setStarting(false);
    engineRef.current = new PushupEngine();
    pausedRef.current = false;
    setPaused(false);
    cancelOpenRef.current = false;
    setCancelOpen(false);
    setStageSafe(cameraLiveRef.current ? 'ready' : 'setup');
  }, [resetSetLocal, setStageSafe]);

  // ---------- render: success ----------

  if (stage === 'success' && result) {
    const wonYear = nextTarget == null;
    return (
      <div className="wrap pt-6 md:pt-10">
        <div className="stage success-pulse mx-auto max-w-[860px] overflow-hidden text-center">
          <div className="mx-auto flex h-32 w-32 items-center justify-center rounded-full border-[6px] border-turf bg-turf/10 sm:h-36 sm:w-36">
            <CheckIcon size={62} strokeWidth={2.4} className="text-turf" />
          </div>
          <p className="score-label mt-7 text-turf">{wonYear ? 'Year completed' : 'Day completed'}</p>
          <h1 className="display-title mt-3 text-[clamp(3.3rem,8.4vw,6rem)] uppercase">
            {wonYear ? 'You went the whole year.' : 'You survived another day.'}
          </h1>
          <p className="mx-auto mt-4 max-w-[48ch] text-[1.04rem] leading-relaxed text-[#c0c8d1]">
            {wonYear
              ? `${result.progress.target} of ${result.progress.target} push-ups confirmed on the server. You finished every day of the ${year} challenge.`
              : `${result.progress.target} of ${result.progress.target} push-ups confirmed on the server. Day ${result.progress.day} is locked into your year.`}
          </p>

          <div className="mx-auto mt-7 grid max-w-[540px] grid-cols-2 gap-px overflow-hidden rounded-2xl border border-line bg-line text-left">
            <div className="bg-panel px-4 py-4">
              <p className="stat-label">{wonYear ? 'Season result' : 'Next target'}</p>
              <p className={`font-num text-[2.2rem] font-extrabold leading-none ${wonYear ? 'text-amber' : ''}`}>
                {nextTarget != null ? `${nextTarget} push-ups` : 'Winner'}
              </p>
            </div>
            <div className="bg-panel px-4 py-4">
              <p className="stat-label">Confirmed today</p>
              <p className="font-num text-[2.2rem] font-extrabold leading-none text-turf">{result.progress.completed}</p>
            </div>
          </div>

          <div className="mt-7 flex flex-wrap justify-center gap-3">
            <Link href="/dashboard" className="btn btn-primary btn-lg">
              Back to home
            </Link>
            <Link href="/profile" className="btn btn-ghost btn-lg">
              See your year
            </Link>
          </div>
          <p className="mt-4 text-[0.82rem] text-muted">
            {nextTarget != null
              ? `The next target unlocks at 00:00 UTC+01:00. Today's set is done.`
              : 'That was the last day of the challenge. Your winner result is locked in and will be archived when the year closes.'}
          </p>
        </div>
      </div>
    );
  }

  // ---------- render: result (partial, rejected, expired, cancelled) ----------

  if (stage === 'result') {
    const acceptedPartial = !!result?.accepted && result.progress.status !== 'COMPLETED';
    const activeUser = result?.user?.status === 'ACTIVE';
    const canRetry = cameraLive && (acceptedPartial || (result?.outcome === 'REJECTED' && activeUser));
    const title = acceptedPartial
      ? 'Set saved.'
      : !result
        ? 'Set not saved.'
        : result.outcome === 'EXPIRED'
          ? 'Deadline passed.'
          : result.outcome === 'ALREADY_COMPLETED'
            ? 'Already complete.'
            : 'Set not counted.';
    const message = !result
      ? submitError ?? 'The set could not be submitted.'
      : result.outcome === 'ACCEPTED'
        ? result.message
        : result.message;
    const heading = acceptedPartial && result ? `${result.repetitions} ${result.repetitions === 1 ? 'rep' : 'reps'} confirmed.` : title;
    const danger = !acceptedPartial;

    return (
      <div className="wrap pt-6 md:pt-10">
        <div className="stage mx-auto max-w-[760px]">
          <p className={`score-label ${danger ? 'text-danger' : 'text-turf'}`}>{danger ? 'Not counted' : 'Progress saved'}</p>
          <h1 className="display-title mt-3 text-[clamp(3rem,7.4vw,5.2rem)]">{heading}</h1>
          <p className="mt-4 max-w-[54ch] text-[1.02rem] leading-relaxed text-[#c0c8d1]">{message}</p>

          {result ? (
            <div className="mt-7 rounded-2xl border border-line bg-ink/50 p-5">
              <div className="flex items-baseline justify-between gap-4">
                <p className="score-label">Today&apos;s progress</p>
                <p className="font-num text-[1.45rem] font-extrabold">
                  {result.progress.completed} <span className="text-muted">/ {result.progress.target}</span>
                </p>
              </div>
              <div className="mt-3 progress-track">
                <div
                  className={`progress-fill ${result.progress.status === 'COMPLETED' ? 'is-good' : danger ? 'is-bad' : ''}`}
                  style={{ width: `${Math.min(100, Math.round((result.progress.completed / Math.max(1, result.progress.target)) * 100))}%` }}
                />
              </div>
              <p className="mt-2.5 text-[0.84rem] text-muted">
                {result.progress.status === 'COMPLETED'
                  ? 'Day complete. Nothing left to do today.'
                  : result.progress.remaining > 0
                    ? `${result.progress.remaining} ${result.progress.remaining === 1 ? 'rep' : 'reps'} left today.`
                    : 'No reps added to today\'s total.'}
              </p>
            </div>
          ) : null}

          <div className="mt-7 flex flex-wrap gap-3">
            {canRetry ? (
              <button type="button" onClick={startAnotherSet} className="btn btn-primary btn-lg">
                Start another set
              </button>
            ) : null}
            <Link href="/dashboard" className={`btn btn-lg ${canRetry ? 'btn-ghost' : 'btn-primary'}`}>
              Back to home
            </Link>
          </div>
        </div>
      </div>
    );
  }

  // ---------- render: arena ----------

  const showCameraPlaceholder = !cameraLive;
  const cueToneClass =
    liveFeedback.cue.tone === 'good'
      ? 'border-turf/40 bg-[#0b1a13]/90 text-[#a8f0c8]'
      : liveFeedback.cue.tone === 'warn'
        ? 'border-amber/40 bg-[#1b1408]/90 text-[#f5d79e]'
        : 'border-white/15 bg-ink/85 text-chalk';
  const cueDotClass =
    liveFeedback.cue.tone === 'good' ? 'bg-turf' : liveFeedback.cue.tone === 'warn' ? 'bg-amber' : 'bg-cobalt';
  const hideCue = paused || cancelOpen || stage === 'calibration-done' || stage === 'syncing' || stage === 'pending-sync';

  return (
    <div className="wrap pt-6 md:pt-9">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <Link href="/dashboard" className="inline-flex items-center gap-1.5 text-[0.84rem] text-muted transition-colors hover:text-chalk">
            <ArrowLeftIcon size={15} />
            Back to home
          </Link>
          <h1 className="display-title mt-2 text-[clamp(2rem,4.4vw,2.9rem)]">
            Day {day}: {dailyCompleted} of {target} done.
          </h1>
        </div>
        <div className="text-right">
          <p className="score-label">Time remaining</p>
          <CountdownDisplay ms={remainingMs} className="mt-1.5 text-[clamp(2rem,4vw,2.6rem)]" />
        </div>
      </div>

      <div className="mt-5 grid items-start gap-4 lg:grid-cols-12 lg:gap-5">
        {/* Camera stage */}
        <section className="relative overflow-hidden rounded-[28px] border border-line bg-black lg:col-span-8" aria-label="Camera trainer">
          <div className="relative aspect-[4/3] w-full sm:aspect-[16/10] lg:aspect-[4/3] xl:aspect-[16/10]">
            <video
              ref={videoRef}
              className={`absolute inset-0 h-full w-full object-cover transition-opacity duration-300 ${mirror ? '-scale-x-100' : ''} ${
                cameraLive ? 'opacity-100' : 'opacity-0'
              }`}
              autoPlay
              playsInline
              muted
              aria-hidden="true"
            />
            <canvas
              ref={canvasRef}
              className={`pointer-events-none absolute inset-0 h-full w-full ${mirror ? '-scale-x-100' : ''}`}
              aria-hidden="true"
            />

            {showCameraPlaceholder ? (
              <div className="absolute inset-0 flex flex-col items-center justify-center px-6 text-center">
                <span className="flex h-16 w-16 items-center justify-center rounded-2xl border border-line bg-panel text-cobalt">
                  {stage === 'starting' ? <span className="spinner" aria-hidden="true" /> : <CameraIcon size={30} />}
                </span>
                {stage === 'starting' ? (
                  <>
                    <p className="mt-5 font-display text-[1.9rem] font-bold uppercase leading-none tracking-[0.03em]">
                      Warming up the camera
                    </p>
                    <p className="mt-2 max-w-[36ch] text-[0.9rem] text-muted">
                      Allow camera access. The on-device pose model loads once, then counting stays local.
                    </p>
                  </>
                ) : (
                  <>
                    <p className="mt-5 font-display text-[2rem] font-bold uppercase leading-none tracking-[0.03em]">Camera off</p>
                    <p className="mt-2 max-w-[34ch] text-[0.9rem] text-muted">
                      Your feed is processed on this device and never saved or uploaded.
                    </p>
                    {cameraError ? (
                      <div className="form-error mt-5 max-w-[460px] text-left" role="alert">
                        {cameraError}
                      </div>
                    ) : null}
                  </>
                )}
              </div>
            ) : null}

            {cameraLive ? (
              <>
                <div className="absolute left-4 top-4 z-10 inline-flex items-center gap-2 rounded-full border border-white/15 bg-ink/75 px-3 py-1.5 font-display text-[0.86rem] font-semibold uppercase leading-none tracking-[0.09em] text-chalk backdrop-blur-md">
                  <span className={`h-1.5 w-1.5 rounded-full ${stage === 'calibrate' ? 'bg-amber' : 'bg-cobalt'}`} aria-hidden="true" />
                  {stage === 'calibrate' ? 'Calibration test' : 'On-device'}
                </div>

                <div className="absolute right-4 top-4 z-10 flex gap-2">
                  <button
                    type="button"
                    onClick={toggleSound}
                    aria-label={soundOn ? 'Turn rep sound off' : 'Turn rep sound on'}
                    title={soundOn ? 'Sound on' : 'Sound off'}
                    className="flex h-10 w-10 items-center justify-center rounded-full border border-white/15 bg-ink/75 text-chalk backdrop-blur-md transition-colors hover:bg-ink"
                  >
                    {soundOn ? <SoundOnIcon size={18} /> : <SoundOffIcon size={18} />}
                  </button>
                  <button
                    type="button"
                    onClick={() => void switchCamera()}
                    disabled={switching || stage === 'syncing' || stage === 'pending-sync'}
                    aria-label="Switch camera"
                    title="Switch camera"
                    className="flex h-10 w-10 items-center justify-center rounded-full border border-white/15 bg-ink/75 text-chalk backdrop-blur-md transition-colors hover:bg-ink disabled:opacity-50"
                  >
                    {switching ? <span className="spinner" aria-hidden="true" /> : <CameraSwitchIcon size={18} />}
                  </button>
                </div>

                {cameraNotice ? (
                  <div className="absolute left-1/2 top-[70px] z-20 w-[min(92%,420px)] -translate-x-1/2 rounded-xl border border-amber/40 bg-[#1b1408]/95 px-3.5 py-2.5 text-center text-[0.82rem] text-[#f5d79e]">
                    {cameraNotice}
                  </div>
                ) : null}

                {!hideCue && (stage === 'calibrate' || stage === 'ready' || stage === 'training') ? (
                  <div
                    className={`absolute inset-x-4 bottom-4 z-10 flex items-center justify-between gap-3 rounded-2xl border px-4 py-3 backdrop-blur-md sm:inset-x-6 sm:bottom-5 sm:px-5 ${cueToneClass}`}
                    aria-live="polite"
                  >
                    <div className="flex min-w-0 items-center gap-3">
                      <span className={`h-2.5 w-2.5 shrink-0 rounded-full ${cueDotClass}`} aria-hidden="true" />
                      <p className="font-display text-[1.35rem] font-bold uppercase leading-tight tracking-[0.03em] sm:text-[1.7rem]">
                        {liveFeedback.cue.text}
                      </p>
                    </div>
                    {liveFeedback.angle != null ? (
                      <span className="hidden shrink-0 font-display text-[1.15rem] font-semibold text-current/70 sm:inline" aria-hidden="true">
                        {Math.round(liveFeedback.angle)}°
                      </span>
                    ) : null}
                  </div>
                ) : null}

                {paused && stage === 'training' && !cancelOpen ? (
                  <div className="absolute inset-0 z-20 flex items-center justify-center bg-ink/80 p-4 backdrop-blur-sm">
                    <div className="text-center">
                      <p className="font-display text-[clamp(3.6rem,8vw,5.2rem)] font-black uppercase leading-none">Paused</p>
                      <p className="mt-2 text-[0.94rem] text-muted">The camera is not counting.</p>
                      <div className="mt-5 flex flex-wrap justify-center gap-3">
                        <button type="button" onClick={() => changePaused(false)} className="btn btn-primary">
                          Resume set
                        </button>
                        <button type="button" onClick={openCancel} className="btn btn-ghost">
                          End set
                        </button>
                      </div>
                    </div>
                  </div>
                ) : null}

                {stage === 'calibration-done' ? (
                  <div className="absolute inset-0 z-20 flex items-center justify-center bg-ink/75 p-4 backdrop-blur-sm">
                    <div className="w-full max-w-[430px] rounded-3xl border border-turf/35 bg-panel p-6 text-center">
                      <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-turf/15 text-turf">
                        <CheckIcon size={26} strokeWidth={2.4} />
                      </span>
                      <p className="mt-4 font-display text-[2.2rem] font-extrabold uppercase leading-none text-turf">
                        Test rep detected
                      </p>
                      <p className="mt-3 text-[0.9rem] leading-relaxed text-[#b9c2cc]">
                        That is a full-range repetition. The tracker sees your shoulder, elbow, wrist and hip. The test rep
                        does not count toward today&apos;s target.
                      </p>
                      {calibrationError ? (
                        <div className="form-error mt-4 text-left" role="alert">
                          {calibrationError}
                        </div>
                      ) : null}
                      <button
                        type="button"
                        onClick={() => void continueAfterCalibration()}
                        disabled={calibrationSaving}
                        className="btn btn-primary btn-block mt-5"
                      >
                        {calibrationSaving ? (
                          <>
                            <span className="spinner" aria-hidden="true" />
                            Saving calibration…
                          </>
                        ) : (
                          'Finish calibration'
                        )}
                      </button>
                    </div>
                  </div>
                ) : null}

                {stage === 'syncing' ? (
                  <div className="absolute inset-0 z-30 flex flex-col items-center justify-center bg-ink/88 p-6 text-center backdrop-blur-sm">
                    <span className="spinner text-amber" aria-hidden="true" />
                    <p className="mt-4 font-display text-[2rem] font-bold uppercase leading-none tracking-[0.03em]">
                      Confirming your set
                    </p>
                    <p className="mt-2 max-w-[36ch] text-[0.9rem] text-muted">
                      Sending {repsRef.current} {repsRef.current === 1 ? 'rep' : 'reps'} to the server. Hold tight.
                    </p>
                  </div>
                ) : null}

                {stage === 'pending-sync' && pendingItem ? (
                  <div className="absolute inset-0 z-30 flex items-center justify-center bg-ink/92 p-4 text-center backdrop-blur-sm">
                    <div className="w-full max-w-[440px]">
                      <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-amber/15 text-amber">
                        <WifiOffIcon size={24} />
                      </span>
                      <p className="mt-4 font-display text-[2.2rem] font-extrabold uppercase leading-none text-amber">
                        Connection lost
                      </p>
                      <p className="mt-3 text-[0.94rem] leading-relaxed text-[#d4c6a6]">
                        {pendingItem.reps > 0
                          ? `${pendingItem.reps} ${pendingItem.reps === 1 ? 'rep is' : 'reps are'} saved on this device.`
                          : 'Your discard is saved on this device.'}{' '}
                        The server confirms them only if they arrive before the deadline. We keep trying automatically.
                      </p>
                      {pendingMessage ? <p className="mt-2 text-[0.82rem] text-muted">{pendingMessage}</p> : null}
                      <div className="mt-5 flex flex-wrap justify-center gap-3">
                        <button type="button" onClick={() => void retryPending()} disabled={pendingBusy} className="btn btn-primary">
                          {pendingBusy ? (
                            <>
                              <span className="spinner" aria-hidden="true" />
                              Trying…
                            </>
                          ) : (
                            'Try again now'
                          )}
                        </button>
                        <Link href="/dashboard" className="btn btn-ghost">
                          Back to home
                        </Link>
                      </div>
                      <p className="mt-3 text-[0.78rem] text-muted">
                        The saved set stays on this device until it is confirmed or the deadline rejects it.
                      </p>
                    </div>
                  </div>
                ) : null}
              </>
            ) : null}
          </div>
        </section>

        {/* Side rail */}
        <aside className="stage flex flex-col justify-between lg:col-span-4">
          {(stage === 'setup' || stage === 'starting') && (
            <>
              <div>
                <p className="score-label">Camera setup</p>
                <h2 className="display-title mt-3 text-[2.3rem]">See the whole rep.</h2>
                <ol className="mt-5 space-y-3.5 text-[0.92rem] leading-relaxed text-[#c0c8d1]">
                  <li className="flex gap-3">
                    <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full border border-line-strong font-display text-[0.9rem] font-bold text-chalk">1</span>
                    Place your phone or laptop to the side, two to three steps away.
                  </li>
                  <li className="flex gap-3">
                    <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full border border-line-strong font-display text-[0.9rem] font-bold text-chalk">2</span>
                    Get shoulder, elbow, wrist and hip in frame from the side or at an angle.
                  </li>
                  <li className="flex gap-3">
                    <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full border border-line-strong font-display text-[0.9rem] font-bold text-chalk">3</span>
                    Keep your body in a straight line with hands under your shoulders.
                  </li>
                </ol>
              </div>
              <div className="mt-7">
                <button type="button" onClick={() => void enableCamera()} disabled={cameraBusy || stage === 'starting'} className="btn btn-primary btn-lg btn-block">
                  {stage === 'starting' ? (
                    <>
                      <span className="spinner" aria-hidden="true" />
                      Starting camera…
                    </>
                  ) : (
                    <>
                      <CameraIcon size={20} />
                      Enable camera
                    </>
                  )}
                </button>
                {cameraError ? (
                  <button type="button" onClick={() => void enableCamera()} className="btn btn-quiet btn-block mt-2">
                    Try camera again
                  </button>
                ) : null}
                <p className="mt-3 flex items-start gap-2 text-[0.8rem] leading-relaxed text-muted">
                  <LockIcon size={15} className="mt-0.5 shrink-0 text-cobalt" />
                  Camera frames are processed on this device and never uploaded or stored.
                </p>
              </div>
            </>
          )}

          {(stage === 'calibrate' || stage === 'calibration-done') && (
            <>
              <div>
                <p className="score-label text-amber">Calibration</p>
                <h2 className="display-title mt-3 text-[2.3rem]">
                  {stage === 'calibration-done' ? 'Test rep detected.' : 'Show one clean rep.'}
                </h2>
                <ol className="mt-5 space-y-3.5 text-[0.92rem] leading-relaxed text-[#c0c8d1]">
                  <li className="flex gap-3">
                    <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full border border-line-strong font-display text-[0.9rem] font-bold text-chalk">1</span>
                    Position yourself side-on, two to three steps from the camera.
                  </li>
                  <li className="flex gap-3">
                    <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full border border-line-strong font-display text-[0.9rem] font-bold text-chalk">2</span>
                    Make sure shoulder, elbow, wrist and hip are visible.
                  </li>
                  <li className="flex gap-3">
                    <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full border border-line-strong font-display text-[0.9rem] font-bold text-chalk">3</span>
                    Do one slow top → bottom → top movement. The test rep does not count.
                  </li>
                </ol>
                <div className="mt-5 flex items-center gap-2.5 text-[0.86rem] text-muted">
                  {stage === 'calibrate' ? (
                    <>
                      <span className="spinner text-amber" aria-hidden="true" />
                      Waiting for a full test rep…
                    </>
                  ) : (
                    <>
                      <CheckIcon size={17} className="text-turf" />
                      <span className="text-[#a8f0c8]">Calibration rep verified. Confirm it in the camera panel.</span>
                    </>
                  )}
                </div>
              </div>
              <p className="mt-7 flex items-start gap-2 text-[0.8rem] leading-relaxed text-muted">
                <LockIcon size={15} className="mt-0.5 shrink-0 text-cobalt" />
                Calibration runs fully on-device. Only the fact that you finished it is saved to your account.
              </p>
            </>
          )}

          {stage === 'ready' && (
            <>
              <div>
                <span className="inline-flex items-center gap-2 rounded-full border border-turf/40 bg-turf/10 px-3 py-1.5 font-display text-[0.9rem] font-semibold uppercase leading-none tracking-[0.09em] text-[#8cebb8]">
                  <CheckIcon size={14} />
                  Calibrated
                </span>
                <p className="score-label mt-5">Ready when you are</p>
                <h2 className="display-title mt-2 text-[2.3rem]">
                  {initialRemaining === 1 ? 'One rep stands in your way.' : `${initialRemaining} reps stand in your way.`}
                </h2>
                <p className="mt-3 text-[0.92rem] leading-relaxed text-muted">
                  Get into a plank, side-on to the camera. The counter starts at zero and stops by itself when you hit
                  today&apos;s target.
                </p>

                {startError ? (
                  <div className="form-error mt-4" role="alert">
                    {startError}
                  </div>
                ) : null}
              </div>

              <div className="mt-7">
                <div className="mb-5 grid grid-cols-2 gap-px overflow-hidden rounded-2xl border border-line bg-line">
                  <div className="bg-panel px-4 py-3.5">
                    <p className="score-label text-[0.82rem]">Done today</p>
                    <p className="mt-1.5 font-num text-[1.8rem] font-extrabold leading-none">
                      {dayBase}
                      <span className="mx-1 text-[1.2rem] text-muted">/</span>
                      <span className="text-[1.35rem] text-[#c8d0d9]">{target}</span>
                    </p>
                  </div>
                  <div className="bg-panel px-4 py-3.5">
                    <p className="score-label text-[0.82rem]">Remaining</p>
                    <p className="mt-1.5 font-num text-[1.8rem] font-extrabold leading-none">{Math.max(0, target - dayBase)}</p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => void startSet()}
                  disabled={starting || deadlinePassed}
                  className="btn btn-primary btn-lg btn-block"
                >
                  {starting ? (
                    <>
                      <span className="spinner" aria-hidden="true" />
                      Opening set…
                    </>
                  ) : deadlinePassed ? (
                    'Deadline reached'
                  ) : (
                    'START SET'
                  )}
                </button>
                {startError ? (
                  <Link href="/dashboard" className="btn btn-ghost btn-block mt-3">
                    Back to home
                  </Link>
                ) : null}
                <p className="mt-3 flex items-start gap-2 text-[0.79rem] leading-relaxed text-muted">
                  <LockIcon size={15} className="mt-0.5 shrink-0 text-cobalt" />
                  Video stays on this device. Only confirmed reps and timing metadata reach the server.
                </p>
              </div>
            </>
          )}

          {(stage === 'training' || stage === 'syncing' || stage === 'pending-sync') && (
            <>
              <div>
                <div className="flex items-center justify-between gap-3">
                  <p className="score-label">Reps this set</p>
                  <span className="text-[0.8rem] text-muted">Day {day}</span>
                </div>
                <p
                  key={reps}
                  className="rep-bump mt-2 font-num text-[clamp(6rem,11vw,7.8rem)] font-black leading-[0.8] text-chalk"
                  aria-label={`${reps} reps counted in this set`}
                >
                  {String(reps).padStart(2, '0')}
                </p>

                <div className="mt-5">
                  <div className="flex items-baseline justify-between gap-3 text-[0.82rem] text-muted">
                    <span>
                      {Math.min(dailyCompleted, target)} / {target} today
                    </span>
                    <span>
                      {sessionRemaining} {sessionRemaining === 1 ? 'rep' : 'reps'} left
                    </span>
                  </div>
                  <div className="mt-2 progress-track">
                    <div
                      className="progress-fill"
                      style={{ width: `${Math.min(100, Math.round((Math.min(dailyCompleted, target) / Math.max(1, target)) * 100))}%` }}
                    />
                  </div>
                </div>

                <div className={`mt-5 rounded-2xl border px-4 py-3.5 ${cueToneClass}`} aria-live="polite">
                  <p className="score-label text-[0.8rem] text-current opacity-70">Tracker</p>
                  <p className="mt-1 font-display text-[1.5rem] font-bold uppercase leading-tight tracking-[0.03em]">
                    {liveFeedback.cue.text}
                  </p>
                  <p className="mt-1.5 text-[0.8rem] opacity-75">
                    {liveFeedback.angle != null ? `Elbow angle ${Math.round(liveFeedback.angle)}°` : 'Waiting for pose'}
                  </p>
                </div>
              </div>

              <div className="mt-6">
                <button
                  type="button"
                  onClick={() => changePaused(true)}
                  disabled={paused || stage !== 'training'}
                  className="btn btn-ghost btn-block"
                >
                  <PauseIcon size={17} />
                  {paused ? 'Set paused' : 'Pause set'}
                </button>
                <button
                  type="button"
                  onClick={openCancel}
                  disabled={stage !== 'training'}
                  className="btn btn-quiet btn-block mt-1.5"
                >
                  Cancel set
                </button>
                <p className="mt-3 flex items-start gap-2 text-[0.78rem] leading-relaxed text-muted">
                  <LockIcon size={14} className="mt-0.5 shrink-0 text-cobalt" />
                  Full reps only: elbow below 95°, then above 150° with a straight torso.
                </p>
              </div>
            </>
          )}
        </aside>
      </div>

      {/* Cancel confirmation */}
      {cancelOpen && stage === 'training' ? (
        <div
          ref={cancelDialogRef}
          className="fixed inset-0 z-50 flex items-end justify-center bg-black/75 p-4 backdrop-blur-sm sm:items-center"
          role="dialog"
          aria-modal="true"
          aria-labelledby="cancel-title"
        >
          <div className="w-full max-w-[460px] rounded-[26px] border border-line bg-panel p-6 sm:p-7">
            <p className="score-label">Cancel set</p>
            <h2 id="cancel-title" className="display-title mt-2 text-[2.4rem]">
              End this set?
            </h2>
            <p className="mt-3 text-[0.93rem] leading-relaxed text-muted">
              {reps > 0
                ? `You have counted ${reps} ${reps === 1 ? 'rep' : 'reps'}. Save them to today's total, or discard the whole set.`
                : 'No reps counted yet. Discarding closes this set without changing your total.'}
            </p>
            <div className="mt-6 flex flex-col gap-2.5">
              {reps > 0 ? (
                <button
                  type="button"
                  onClick={() => {
                    closeCancel();
                    void handleSubmit('finish');
                  }}
                  className="btn btn-primary btn-block"
                >
                  Save {reps} {reps === 1 ? 'rep' : 'reps'} and end
                </button>
              ) : null}
              <button
                type="button"
                onClick={() => {
                  closeCancel();
                  void handleSubmit('discard');
                }}
                className="btn btn-danger btn-block"
              >
                Discard set
              </button>
              <button type="button" onClick={closeCancel} data-autofocus className="btn btn-quiet btn-block">
                Keep going
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {/* Accessibility helper for year context */}
      <span className="sr-only">
        Challenge {year}, day {day} of the current year.
      </span>
    </div>
  );
}
