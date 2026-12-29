'use client';

import type { ReactNode, RefObject } from 'react';
import { CameraIcon, CameraSwitchIcon, SoundOffIcon, SoundOnIcon } from '@/components/Icons';
import type { TrackerFeedback } from '@/lib/client/usePoseTracker';

type CueTone = TrackerFeedback['cue']['tone'];
type Tone = 'cobalt' | 'amber';
type BadgeTone = Tone | 'amber-dot';

export const CAMERA_SETUP_STEPS = [
  'Place your phone or laptop to the side, two to three steps away.',
  'Get shoulder, elbow, wrist and hip in frame from the side or at an angle.',
  'Keep your body in a straight line with hands under your shoulders.',
] as const;

export function poseCheckSteps(repWord: 'test' | 'check'): readonly string[] {
  return [
    'Position yourself side-on, two to three steps from the camera.',
    'Make sure shoulder, elbow, wrist and hip are visible.',
    `Do one slow top → bottom → top movement. The ${repWord} rep does not count.`,
  ];
}

export function cuePanelClass(tone: CueTone): string {
  return tone === 'good'
    ? 'border-turf/40 bg-[#0b1a13]/90 text-[#a8f0c8]'
    : tone === 'warn'
      ? 'border-amber/40 bg-[#1b1408]/90 text-[#f5d79e]'
      : 'border-white/15 bg-ink/85 text-chalk';
}

function cueDotClass(tone: CueTone): string {
  return tone === 'good' ? 'bg-turf' : tone === 'warn' ? 'bg-amber' : 'bg-cobalt';
}

const BADGE_CLASS: Record<BadgeTone, string> = {
  cobalt: 'border-white/15 text-chalk',
  amber: 'border-amber/35 text-[#f5d79e]',
  'amber-dot': 'border-white/15 text-chalk',
};
const BADGE_DOT_CLASS: Record<BadgeTone, string> = {
  cobalt: 'bg-cobalt',
  amber: 'bg-amber',
  'amber-dot': 'bg-amber',
};
const PLACEHOLDER_ICON_CLASS: Record<Tone, string> = { cobalt: 'text-cobalt', amber: 'text-amber' };

export function TrainerSteps({ steps }: { steps: readonly string[] }) {
  return (
    <ol className="mt-5 space-y-3.5 text-[0.92rem] leading-relaxed text-[#c0c8d1]">
      {steps.map((step, index) => (
        <li key={step} className="flex gap-3">
          <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full border border-line-strong font-display text-[0.9rem] font-bold text-chalk">
            {index + 1}
          </span>
          {step}
        </li>
      ))}
    </ol>
  );
}

export function PausedOverlay({
  resumeLabel,
  endLabel,
  onResume,
  onEnd,
}: {
  resumeLabel: string;
  endLabel: string;
  onResume: () => void;
  onEnd: () => void;
}) {
  return (
    <div className="absolute inset-0 z-20 flex items-center justify-center bg-ink/80 p-4 backdrop-blur-sm">
      <div className="text-center">
        <p className="font-display text-[clamp(3.6rem,8vw,5.2rem)] font-black uppercase leading-none">Paused</p>
        <p className="mt-2 text-[0.94rem] text-muted">The camera is not counting.</p>
        <div className="mt-5 flex flex-wrap justify-center gap-3">
          <button type="button" onClick={onResume} className="btn btn-primary">
            {resumeLabel}
          </button>
          <button type="button" onClick={onEnd} className="btn btn-ghost">
            {endLabel}
          </button>
        </div>
      </div>
    </div>
  );
}

export interface CameraStageProps {
  ariaLabel: string;
  canvasRef: RefObject<HTMLCanvasElement | null>;
  setVideoRef: (element: HTMLVideoElement | null) => void;
  cameraLive: boolean;
  mirror: boolean;
  starting: boolean;
  cameraError: string | null;
  cameraNotice: string | null;
  switching: boolean;
  soundOn: boolean;
  onToggleSound: () => void;
  onSwitchCamera: () => void;
  switchDisabled?: boolean;
  badgeLabel: string;
  badgeTone: BadgeTone;
  tone: Tone;
  cue: TrackerFeedback | null;
  children?: ReactNode;
}

/**
 * Shared camera view used by the real trainer and the test area: video,
 * skeleton overlay, placeholder, status badge, sound/camera controls and the
 * live cue bar. Overlays (paused, calibration, syncing, ...) go in `children`.
 */
export function CameraStage({
  ariaLabel,
  canvasRef,
  setVideoRef,
  cameraLive,
  mirror,
  starting,
  cameraError,
  cameraNotice,
  switching,
  soundOn,
  onToggleSound,
  onSwitchCamera,
  switchDisabled = false,
  badgeLabel,
  badgeTone,
  tone,
  cue,
  children,
}: CameraStageProps) {
  return (
    <section className="relative overflow-hidden rounded-[28px] border border-line bg-black lg:col-span-8" aria-label={ariaLabel}>
      <div className="relative aspect-[4/3] w-full sm:aspect-[16/10] lg:aspect-[4/3] xl:aspect-[16/10]">
        <video
          ref={setVideoRef}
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

        {!cameraLive ? (
          <div className="absolute inset-0 flex flex-col items-center justify-center px-6 text-center">
            <span
              className={`flex h-16 w-16 items-center justify-center rounded-2xl border border-line bg-panel ${PLACEHOLDER_ICON_CLASS[tone]}`}
            >
              {starting ? <span className="spinner" aria-hidden="true" /> : <CameraIcon size={30} />}
            </span>
            {starting ? (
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
                <p className="mt-5 font-display text-[2rem] font-bold uppercase leading-none tracking-[0.03em]">
                  Camera off
                </p>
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
            <div
              className={`absolute left-4 top-4 z-10 inline-flex items-center gap-2 rounded-full border bg-ink/75 px-3 py-1.5 font-display text-[0.86rem] font-semibold uppercase leading-none tracking-[0.09em] backdrop-blur-md ${BADGE_CLASS[badgeTone]}`}
            >
              <span className={`h-1.5 w-1.5 rounded-full ${BADGE_DOT_CLASS[badgeTone]}`} aria-hidden="true" />
              {badgeLabel}
            </div>

            <div className="absolute right-4 top-4 z-10 flex gap-2">
              <button
                type="button"
                onClick={onToggleSound}
                aria-label={soundOn ? 'Turn rep sound off' : 'Turn rep sound on'}
                title={soundOn ? 'Sound on' : 'Sound off'}
                className="flex h-10 w-10 items-center justify-center rounded-full border border-white/15 bg-ink/75 text-chalk backdrop-blur-md transition-colors hover:bg-ink"
              >
                {soundOn ? <SoundOnIcon size={18} /> : <SoundOffIcon size={18} />}
              </button>
              <button
                type="button"
                onClick={onSwitchCamera}
                disabled={switching || switchDisabled}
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

            {cue ? (
              <div
                className={`absolute inset-x-4 bottom-4 z-10 flex items-center justify-between gap-3 rounded-2xl border px-4 py-3 backdrop-blur-md sm:inset-x-6 sm:bottom-5 sm:px-5 ${cuePanelClass(cue.cue.tone)}`}
                aria-live="polite"
              >
                <div className="flex min-w-0 items-center gap-3">
                  <span className={`h-2.5 w-2.5 shrink-0 rounded-full ${cueDotClass(cue.cue.tone)}`} aria-hidden="true" />
                  <p className="font-display text-[1.35rem] font-bold uppercase leading-tight tracking-[0.03em] sm:text-[1.7rem]">
                    {cue.cue.text}
                  </p>
                </div>
                {cue.angle != null ? (
                  <span className="hidden shrink-0 font-display text-[1.15rem] font-semibold text-current/70 sm:inline" aria-hidden="true">
                    {Math.round(cue.angle)}°
                  </span>
                ) : null}
              </div>
            ) : null}

            {children}
          </>
        ) : null}
      </div>
    </section>
  );
}
