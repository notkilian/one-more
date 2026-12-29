import type { NormalizedLandmark } from '@mediapipe/tasks-vision';

// Lines that make up the body overlay. Core push-up landmarks are drawn
// brighter than lower legs and feet.
const LINES: Array<{ a: number; b: number; soft?: boolean }> = [
  { a: 11, b: 12 },
  { a: 11, b: 13 },
  { a: 13, b: 15 },
  { a: 12, b: 14 },
  { a: 14, b: 16 },
  { a: 11, b: 23 },
  { a: 12, b: 24 },
  { a: 23, b: 24 },
  { a: 23, b: 25, soft: true },
  { a: 25, b: 27, soft: true },
  { a: 24, b: 26, soft: true },
  { a: 26, b: 28, soft: true },
  { a: 27, b: 31, soft: true },
  { a: 28, b: 32, soft: true },
];

const CORE_POINTS = [11, 12, 13, 14, 15, 16, 23, 24];
const SOFT_POINTS = [25, 26, 27, 28, 31, 32];

/**
 * Draw the pose skeleton on the overlay canvas, mapped to the same
 * `object-fit: cover` geometry as the underlying video. Both elements are
 * mirrored together via CSS when using a front camera, so raw normalised
 * coordinates are used here.
 */
export function drawPoseOverlay(
  canvas: HTMLCanvasElement,
  video: HTMLVideoElement,
  landmarks: NormalizedLandmark[] | null | undefined,
): void {
  const cw = canvas.clientWidth;
  const ch = canvas.clientHeight;
  if (cw === 0 || ch === 0) return;
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const targetW = Math.round(cw * dpr);
  const targetH = Math.round(ch * dpr);
  if (canvas.width !== targetW || canvas.height !== targetH) {
    canvas.width = targetW;
    canvas.height = targetH;
  }
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, cw, ch);
  if (!landmarks || landmarks.length < 29) return;

  const vw = video.videoWidth || 16;
  const vh = video.videoHeight || 9;
  const scale = Math.max(cw / vw, ch / vh);
  const drawW = vw * scale;
  const drawH = vh * scale;
  const offsetX = (cw - drawW) / 2;
  const offsetY = (ch - drawH) / 2;
  const px = (index: number) => offsetX + landmarks[index].x * drawW;
  const py = (index: number) => offsetY + landmarks[index].y * drawH;
  const vis = (index: number) => {
    const v = landmarks[index]?.visibility;
    return v === undefined ? 1 : Math.max(0, Math.min(1, v));
  };

  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  for (const line of LINES) {
    const la = landmarks[line.a];
    const lb = landmarks[line.b];
    if (!la || !lb) continue;
    if (vis(line.a) < 0.35 || vis(line.b) < 0.35) continue;
    ctx.beginPath();
    ctx.moveTo(px(line.a), py(line.a));
    ctx.lineTo(px(line.b), py(line.b));
    if (line.soft) {
      ctx.strokeStyle = 'rgba(215, 224, 234, 0.45)';
      ctx.lineWidth = 2;
    } else {
      ctx.strokeStyle = 'rgba(107, 138, 253, 0.95)';
      ctx.lineWidth = 3;
    }
    ctx.stroke();
  }

  for (const index of SOFT_POINTS) {
    if (!landmarks[index] || vis(index) < 0.35) continue;
    ctx.beginPath();
    ctx.arc(px(index), py(index), 3, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(243, 240, 233, 0.55)';
    ctx.fill();
  }

  for (const index of CORE_POINTS) {
    if (!landmarks[index] || vis(index) < 0.4) continue;
    ctx.beginPath();
    ctx.arc(px(index), py(index), 5, 0, Math.PI * 2);
    ctx.fillStyle = '#f3f0e9';
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = 'rgba(7, 9, 12, 0.65)';
    ctx.stroke();
  }
}

export function clearPoseOverlay(canvas: HTMLCanvasElement | null): void {
  if (!canvas) return;
  const ctx = canvas.getContext('2d');
  if (ctx) ctx.clearRect(0, 0, canvas.width, canvas.height);
}
