import type { Adjustments } from '../state';

/**
 * A prepared colour adjustment, applied in this order (like CSS filters, each
 * step clamped to 0–255 before the next):
 *   brightness → contrast → hue → saturation → invert → tint (multiply)
 *
 * Per-channel steps are baked into 256-entry lookup tables; hue and
 * saturation are 3×3 matrices.
 */
export interface ColorOp {
  /** Brightness + contrast (same for all channels), or null. */
  pre: Uint8Array | null;
  /** Hue, then saturation: row-major 3×3 matrices (each clamped after). */
  matrices: number[][];
  /** Invert + tint, one table per channel, or null. */
  post: [Uint8Array, Uint8Array, Uint8Array] | null;
}

const clamp255 = (v: number) => (v < 0 ? 0 : v > 255 ? 255 : Math.round(v));

/** Hue rotation and saturation use the same luminance weights as CSS filters. */
function hueRotate(deg: number): number[] {
  const a = (deg * Math.PI) / 180;
  const c = Math.cos(a);
  const s = Math.sin(a);
  return [
    0.213 + c * 0.787 - s * 0.213, 0.715 - c * 0.715 - s * 0.715, 0.072 - c * 0.072 + s * 0.928,
    0.213 - c * 0.213 + s * 0.143, 0.715 + c * 0.285 + s * 0.14, 0.072 - c * 0.072 - s * 0.283,
    0.213 - c * 0.213 - s * 0.787, 0.715 - c * 0.715 + s * 0.715, 0.072 + c * 0.928 + s * 0.072,
  ];
}

function saturate(k: number): number[] {
  return [
    0.213 + 0.787 * k, 0.715 - 0.715 * k, 0.072 - 0.072 * k,
    0.213 - 0.213 * k, 0.715 + 0.285 * k, 0.072 - 0.072 * k,
    0.213 - 0.213 * k, 0.715 - 0.715 * k, 0.072 + 0.928 * k,
  ];
}

export function hexToRgb(hex: string): [number, number, number] {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

/** Prepare the panel's settings. Returns null when nothing would change. */
export function colorOp(adj: Adjustments, tint: string): ColorOp | null {
  let pre: Uint8Array | null = null;
  if (adj.brightness || adj.contrast) {
    const kb = 1 + adj.brightness / 100;
    const kc = 1 + adj.contrast / 100;
    pre = new Uint8Array(256);
    for (let v = 0; v < 256; v++) {
      const b = clamp255(v * kb);
      pre[v] = clamp255((b - 127.5) * kc + 127.5);
    }
  }

  const matrices: number[][] = [];
  if (adj.hue) matrices.push(hueRotate(adj.hue));
  if (adj.saturation) matrices.push(saturate(1 + adj.saturation / 100));

  let post: ColorOp['post'] = null;
  const t = hexToRgb(tint);
  if (adj.invert || t.some((v) => v !== 255)) {
    post = [new Uint8Array(256), new Uint8Array(256), new Uint8Array(256)];
    for (let ch = 0; ch < 3; ch++) {
      for (let v = 0; v < 256; v++) {
        const x = adj.invert ? 255 - v : v;
        post[ch][v] = clamp255((x * t[ch]) / 255);
      }
    }
  }

  return pre || matrices.length || post ? { pre, matrices, post } : null;
}

function applyToRgb(op: ColorOp, r: number, g: number, b: number): [number, number, number] {
  if (op.pre) {
    r = op.pre[r];
    g = op.pre[g];
    b = op.pre[b];
  }
  for (const m of op.matrices) {
    const nr = clamp255(m[0] * r + m[1] * g + m[2] * b);
    const ng = clamp255(m[3] * r + m[4] * g + m[5] * b);
    const nb = clamp255(m[6] * r + m[7] * g + m[8] * b);
    r = nr;
    g = ng;
    b = nb;
  }
  if (op.post) {
    r = op.post[0][r];
    g = op.post[1][g];
    b = op.post[2][b];
  }
  return [r, g, b];
}

/** Apply to every pixel of a canvas (alpha untouched). */
export function applyColorOp(canvas: HTMLCanvasElement, op: ColorOp): void {
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
  const img = ctx.getImageData(0, 0, canvas.width, canvas.height);
  const d = img.data;
  const { pre, post } = op;
  const ms = op.matrices;
  const n = ms.length;
  const [pr, pg, pb] = post ?? [null, null, null];
  for (let p = 0; p < d.length; p += 4) {
    if (d[p + 3] === 0) continue;
    let r = d[p];
    let g = d[p + 1];
    let b = d[p + 2];
    if (pre) {
      r = pre[r];
      g = pre[g];
      b = pre[b];
    }
    for (let k = 0; k < n; k++) {
      const m = ms[k];
      const nr = m[0] * r + m[1] * g + m[2] * b;
      const ng = m[3] * r + m[4] * g + m[5] * b;
      const nb = m[6] * r + m[7] * g + m[8] * b;
      r = nr < 0 ? 0 : nr > 255 ? 255 : (nr + 0.5) | 0;
      g = ng < 0 ? 0 : ng > 255 ? 255 : (ng + 0.5) | 0;
      b = nb < 0 ? 0 : nb > 255 ? 255 : (nb + 0.5) | 0;
    }
    if (pr) {
      r = pr[r];
      g = pg![g];
      b = pb![b];
    }
    d[p] = r;
    d[p + 1] = g;
    d[p + 2] = b;
  }
  ctx.putImageData(img, 0, 0);
}

/** Apply to a single CSS hex colour (a solid material needs no per-pixel work). */
export function adjustHex(hex: string, op: ColorOp | null): string {
  if (!op) return hex;
  const [r, g, b] = applyToRgb(op, ...hexToRgb(hex));
  return '#' + [r, g, b].map((v) => v.toString(16).padStart(2, '0')).join('');
}
