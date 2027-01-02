'use client';

import { useCallback, useRef, useState } from 'react';
import Link from 'next/link';
import { ArrowLeftIcon, CameraIcon, CheckIcon, LockIcon, PauseIcon } from '@/components/Icons';
import {
  CAMERA_SETUP_STEPS,
  CameraStage,
  PausedOverlay,
  TrainerSteps,
  cuePanelClass,
  poseCheckSteps,
} from '@/components/TrainerStage';
import { STEP_INTO_FRAME_CUE, usePoseTracker, type RepDecision, type TrackerMode } from '@/lib/client/usePoseTracker';
import { DEFAULT_PUSHUP_CONFIG, type CompletedRep } from '@/lib/pushup';

type Stage = 'setup' | 'starting' | 'calibrate' | 'calibration-done' | 'ready' | 'testing' | 'finished';

const POSE_CHECK_STEPS = poseCheckSteps('check');
const REP_RULE_HINT = `Full reps only: elbow below ${DEFAULT_PUSHUP_CONFIG.downAngle}°, then above ${DEFAULT_PUSHUP_CONFIG.upAngle}° with a straight torso.`;

/**
 * Test area: the real on-device camera counter and pose check, for any signed-in
 * account, including eliminated and finished ones. Nothing here calls the
 * training API, writes to the pending queue or changes challenge data.
 */
export function TestArena({ calibrated }: { calibrated: boolean }) {
  const [stage, setStage] = useState<Stage>('setup');
  const stageRef = useRef<Stage>('setup');
  const setStageSafe = useCallback((next: Stage) => {
    stageRef.current = next;
    setStage(next);
  }, []);

  const [paused, setPaused] = useState(false);
  const pausedRef = useRef(false);
  const calibrationDetectedRef = useRef(false);
  const calibratedRef = useRef(calibrated);
  const [reps, setReps] = useState(0);
  const repsRef = useRef(0);

  const getTrackerMode = useCallback((): TrackerMode => {
    const current = stageRef.current;
    if (current === 'calibration-done') return 'overlay';
    if (current === 'calibrate' || current === 'ready') return 'live';
    if (current === 'testing' && !pausedRef.current) return 'live';
    return 'off';
  }, []);

  const handleRepDetected = useCallback(
    (_rep: CompletedRep | null): RepDecision => {
      const current = stageRef.current;
      if (current === 'calibrate') {
        if (calibrationDetectedRef.current) return 'ignored';
        calibrationDetectedRef.current = true;
        calibratedRef.current = true;
        setStageSafe('calibration-done');
        return 'counted';
      }
      if (current !== 'testing' || pausedRef.current) return 'ignored';
      repsRef.current += 1;
      setReps(repsRef.current);
      try {
        navigator.vibrate?.(25);
      } catch {
        // Vibration is optional.
      }
      return 'counted';
    },
    [setStageSafe],
  );

  const {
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
    toggleSound,
  } = usePoseTracker({ getMode: getTrackerMode, onRep: handleRepDetected });

  const liveFeedback = feedback ?? { cue: STEP_INTO_FRAME_CUE, angle: null };

  const enableCamera = useCallback(async () => {
    if (cameraBusy || stageRef.current === 'starting') return;
    setStageSafe('starting');
    const ok = await startCamera();
    if (!ok) {
      setStageSafe('setup');
      return;
    }
    pausedRef.current = false;
    setPaused(false);
    calibrationDetectedRef.current = false;
    setStageSafe(calibratedRef.current ? 'ready' : 'calibrate');
  }, [cameraBusy, setStageSafe, startCamera]);

  const startTest = useCallback(() => {
    repsRef.current = 0;
    setReps(0);
    pausedRef.current = false;
    setPaused(false);
    calibrationDetectedRef.current = false;
    resetEngine();
    setStageSafe('testing');
  }, [resetEngine, setStageSafe]);

  const changePaused = useCallback(
    (value: boolean) => {
      pausedRef.current = value;
      setPaused(value);
      if (!value) resetEngine();
    },
    [resetEngine],
  );

  const finishTest = useCallback(() => {
    pausedRef.current = false;
    setPaused(false);
    stopCamera();
    setStageSafe('finished');
  }, [setStageSafe, stopCamera]);

  const runAnotherTest = useCallback(() => {
    repsRef.current = 0;
    setReps(0);
    calibrationDetectedRef.current = false;
    void enableCamera();
  }, [enableCamera]);

  // ---------- render: finished ----------

  if (stage === 'finished') {
    return (
      <div className="wrap pt-6 md:pt-10">
        <div className="stage mx-auto max-w-[760px]">
          <p className="score-label text-amber">Test area · not saved</p>
          <h1 className="display-title mt-3 text-[clamp(3rem,7.4vw,5.2rem)]">Test finished.</h1>
          <p className="mt-4 max-w-[54ch] text-[1.02rem] leading-relaxed text-[#c0c8d1]">
            {reps > 0
              ? `The tracker counted ${reps} ${reps === 1 ? 'rep' : 'reps'} on this device.`
              : 'The tracker counted no reps in this run.'}{' '}
            Nothing was sent to the server, and your challenge progress, stats and rank did not change.
          </p>
          <div className="mt-7 rounded-2xl border border-line bg-ink/50 p-5">
            <div className="flex items-baseline justify-between gap-4">
              <p className="score-label">Reps counted</p>
              <p className="font-num text-[2.6rem] font-extrabold leading-none tabular-nums">{reps}</p>
            </div>
            <p className="mt-2.5 text-[0.84rem] text-muted">
              {reps > 0
                ? 'This was a test run. It is not part of your challenge history.'
                : 'Tip: get your shoulder, elbow, wrist and hip in frame from the side and do one slow, full rep.'}
            </p>
          </div>
          <div className="mt-7 flex flex-wrap gap-3">
            <button type="button" onClick={runAnotherTest} className="btn btn-primary btn-lg">
              Run another test
            </button>
            <Link href="/dashboard" className="btn btn-ghost btn-lg">
              Back to home
            </Link>
          </div>
          <p className="mt-4 text-[0.82rem] text-muted">The camera is off. Leaving this page stops the tracker as well.</p>
        </div>
      </div>
    );
  }

  // ---------- render: arena ----------

  const trackerToneClass = cuePanelClass(liveFeedback.cue.tone);
  const hideCue = paused || stage === 'calibration-done';
  const showCue = !hideCue && (stage === 'calibrate' || stage === 'ready' || stage === 'testing');

  return (
    <div className="wrap pt-6 md:pt-9">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <Link href="/dashboard" className="inline-flex items-center gap-1.5 text-[0.84rem] text-muted transition-colors hover:text-chalk">
            <ArrowLeftIcon size={15} />
            Back to home
          </Link>
          <p className="score-label mt-3 text-amber">Test area</p>
          <h1 className="display-title mt-1.5 text-[clamp(2rem,4.4vw,2.9rem)]">Test the camera tracker.</h1>
        </div>
        <p className="max-w-[330px] rounded-2xl border border-amber/30 bg-amber/[0.06] px-4 py-3 text-[0.82rem] leading-relaxed text-[#f5d79e]">
          <span className="font-semibold">Test only.</span> Works for active, finished and eliminated accounts. Reps
          stay on this device and never change your challenge progress.
        </p>
      </div>

      <div className="mt-5 grid items-start gap-4 lg:grid-cols-12 lg:gap-5">
        {/* Camera stage */}
        <CameraStage
          ariaLabel="Camera trainer (test area)"
          canvasRef={canvasRef}
          setVideoRef={setVideoRef}
          cameraLive={cameraLive}
          mirror={mirror}
          starting={stage === 'starting'}
          cameraError={cameraError}
          cameraNotice={cameraNotice}
          switching={switching}
          soundOn={soundOn}
          onToggleSound={toggleSound}
          onSwitchCamera={() => void switchCamera()}
          badgeLabel={stage === 'calibrate' ? 'Pose check' : 'Test mode'}
          badgeTone="amber"
          tone="amber"
          cue={showCue ? liveFeedback : null}
        >
          {paused && stage === 'testing' ? (
            <PausedOverlay
              resumeLabel="Resume test"
              endLabel="End test"
              onResume={() => changePaused(false)}
              onEnd={finishTest}
            />
          ) : null}

          {stage === 'calibration-done' ? (
            <div className="absolute inset-0 z-20 flex items-center justify-center bg-ink/75 p-4 backdrop-blur-sm">
              <div className="w-full max-w-[430px] rounded-3xl border border-turf/35 bg-panel p-6 text-center">
                <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-turf/15 text-turf">
                  <CheckIcon size={26} strokeWidth={2.4} />
                </span>
                <p className="mt-4 font-display text-[2.2rem] font-extrabold uppercase leading-none text-turf">
                  Pose check passed
                </p>
                <p className="mt-3 text-[0.9rem] leading-relaxed text-[#b9c2cc]">
                  That is a full-range repetition. The tracker sees your shoulder, elbow, wrist and hip. The check rep
                  is not added to the test count.
                </p>
                <button type="button" onClick={startTest} className="btn btn-primary btn-block mt-5">
                  Start test
                </button>
              </div>
            </div>
          ) : null}
        </CameraStage>

        {/* Side rail */}
        <aside className="stage flex flex-col justify-between lg:col-span-4">
          {(stage === 'setup' || stage === 'starting') && (
            <>
              <div>
                <p className="score-label">Test camera setup</p>
                <h2 className="display-title mt-3 text-[2.3rem]">See the whole rep.</h2>
                <TrainerSteps steps={CAMERA_SETUP_STEPS} />
              </div>
              <div className="mt-7">
                <button
                  type="button"
                  onClick={() => void enableCamera()}
                  disabled={cameraBusy || stage === 'starting'}
                  className="btn btn-primary btn-lg btn-block"
                >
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
                <p className="score-label text-amber">Pose check</p>
                <h2 className="display-title mt-3 text-[2.3rem]">
                  {stage === 'calibration-done' ? 'Pose check passed.' : 'Show one clean rep.'}
                </h2>
                <TrainerSteps steps={POSE_CHECK_STEPS} />
                <div className="mt-5 flex items-center gap-2.5 text-[0.86rem] text-muted">
                  {stage === 'calibrate' ? (
                    <>
                      <span className="spinner text-amber" aria-hidden="true" />
                      Waiting for one full rep…
                    </>
                  ) : (
                    <>
                      <CheckIcon size={17} className="text-turf" />
                      <span className="text-[#a8f0c8]">Rep detected. Start your test in the camera panel.</span>
                    </>
                  )}
                </div>
              </div>
              <p className="mt-7 flex items-start gap-2 text-[0.8rem] leading-relaxed text-muted">
                <LockIcon size={15} className="mt-0.5 shrink-0 text-cobalt" />
                This check runs on this device and is not saved to your account.
              </p>
            </>
          )}

          {stage === 'ready' && (
            <>
              <div>
                <span className="inline-flex items-center gap-2 rounded-full border border-turf/40 bg-turf/10 px-3 py-1.5 font-display text-[0.9rem] font-semibold uppercase leading-none tracking-[0.09em] text-[#8cebb8]">
                  <CheckIcon size={14} />
                  Tracker ready
                </span>
                <p className="score-label mt-5">Ready when you are</p>
                <h2 className="display-title mt-2 text-[2.3rem]">Start your test run.</h2>
                <p className="mt-3 text-[0.92rem] leading-relaxed text-muted">
                  Get into a plank, side-on to the camera. The counter starts at zero and keeps counting until you end
                  the test.
                </p>
              </div>
              <div className="mt-7">
                <button type="button" onClick={startTest} className="btn btn-primary btn-lg btn-block">
                  START TEST
                </button>
                <p className="mt-3 flex items-start gap-2 text-[0.79rem] leading-relaxed text-muted">
                  <LockIcon size={15} className="mt-0.5 shrink-0 text-cobalt" />
                  {REP_RULE_HINT} Test reps never reach the server.
                </p>
              </div>
            </>
          )}

          {stage === 'testing' && (
            <>
              <div>
                <div className="flex items-center justify-between gap-3">
                  <p className="score-label">Reps in this test</p>
                  <span className="text-[0.8rem] text-muted">Not saved</span>
                </div>
                <p
                  key={reps}
                  className="rep-bump mt-2 font-num text-[clamp(6rem,11vw,7.8rem)] font-black leading-[0.8] text-chalk"
                  aria-label={`${reps} reps counted in this test`}
                >
                  {String(reps).padStart(2, '0')}
                </p>

                <div className={`mt-5 rounded-2xl border px-4 py-3.5 ${trackerToneClass}`} aria-live="polite">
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
                  disabled={paused}
                  className="btn btn-ghost btn-block"
                >
                  <PauseIcon size={17} />
                  {paused ? 'Test paused' : 'Pause test'}
                </button>
                <button type="button" onClick={finishTest} className="btn btn-quiet btn-block mt-1.5">
                  End test
                </button>
                <p className="mt-3 flex items-start gap-2 text-[0.78rem] leading-relaxed text-muted">
                  <LockIcon size={14} className="mt-0.5 shrink-0 text-cobalt" />
                  {REP_RULE_HINT}
                </p>
              </div>
            </>
          )}
        </aside>
      </div>
    </div>
  );
}
