import type { Tile } from '../patterns/types';

/**
 * A tile's own axes: where it sits, which way it runs, and how long and wide
 * it is along that direction. Used to lay an image along each plank's length,
 * so wood grain follows the plank in herringbone, chevron, basketweave...
 */
export interface TileFrame {
  cx: number;
  cy: number;
  /** Direction of the tile's length, radians. 0 for round-ish tiles. */
  angle: number;
  length: number;
  width: number;
}

const cache = new WeakMap<Tile, TileFrame>();

export function tileFrame(t: Tile): TileFrame {
  const hit = cache.get(t);
  if (hit) return hit;
  const f = computeFrame(t);
  cache.set(t, f);
  return f;
}

function computeFrame(t: Tile): TileFrame {
  const p = t.pts;
  const n = p.length;

  // Area moments (shoelace form) give the centroid and the main axis.
  let a = 0, cx = 0, cy = 0, sxx = 0, syy = 0, sxy = 0;
  for (let i = 0; i < n; i++) {
    const [x0, y0] = p[i];
    const [x1, y1] = p[(i + 1) % n];
    const c = x0 * y1 - x1 * y0;
    a += c;
    cx += (x0 + x1) * c;
    cy += (y0 + y1) * c;
    sxx += (x0 * x0 + x0 * x1 + x1 * x1) * c;
    syy += (y0 * y0 + y0 * y1 + y1 * y1) * c;
    sxy += (x0 * y1 + 2 * x0 * y0 + 2 * x1 * y1 + x1 * y0) * c;
  }
  a /= 2;
  cx /= 6 * a;
  cy /= 6 * a;
  // Spread about the centroid.
  const vxx = sxx / (12 * a) - cx * cx;
  const vyy = syy / (12 * a) - cy * cy;
  const vxy = sxy / (24 * a) - cx * cy;

  const mean = (vxx + vyy) / 2;
  const d = Math.hypot((vxx - vyy) / 2, vxy);
  const elongated = mean > 0 && (mean + d) / (mean - d || 1e-9) > 1.15;

  let angle = 0;
  if (elongated) {
    const axis = 0.5 * Math.atan2(2 * vxy, vxx - vyy);
    // Snap to the nearest long edge so the image runs exactly along the plank.
    let longest = 0;
    for (let i = 0; i < n; i++) longest = Math.max(longest, edgeLen(p, i));
    let best = axis;
    let bestDiff = Infinity;
    for (let i = 0; i < n; i++) {
      if (edgeLen(p, i) < longest * 0.25) continue;
      const [x0, y0] = p[i];
      const [x1, y1] = p[(i + 1) % n];
      const e = Math.atan2(y1 - y0, x1 - x0);
      const diff = Math.abs(wrapHalfTurn(e - axis));
      if (diff < bestDiff) {
        bestDiff = diff;
        best = e;
      }
    }
    angle = wrapHalfTurn(best);
  }

  // Extents along the tile's own axes.
  const ux = Math.cos(angle);
  const uy = Math.sin(angle);
  let u0 = Infinity, u1 = -Infinity, v0 = Infinity, v1 = -Infinity;
  for (const [x, y] of p) {
    const u = (x - cx) * ux + (y - cy) * uy;
    const v = -(x - cx) * uy + (y - cy) * ux;
    u0 = Math.min(u0, u);
    u1 = Math.max(u1, u);
    v0 = Math.min(v0, v);
    v1 = Math.max(v1, v);
  }
  const um = (u0 + u1) / 2;
  const vm = (v0 + v1) / 2;
  return {
    cx: cx + um * ux - vm * uy,
    cy: cy + um * uy + vm * ux,
    angle,
    length: u1 - u0,
    width: v1 - v0,
  };
}

function edgeLen(p: Tile['pts'], i: number) {
  const [x0, y0] = p[i];
  const [x1, y1] = p[(i + 1) % p.length];
  return Math.hypot(x1 - x0, y1 - y0);
}

/** Bring an angle into (−90°, 90°]: a line's direction, ignoring which way it points. */
function wrapHalfTurn(a: number) {
  while (a > Math.PI / 2) a -= Math.PI;
  while (a <= -Math.PI / 2) a += Math.PI;
  return a;
}

/** Small, fast, seeded random numbers: the same seed and tile always give the same values. */
export function tileRandom(seed: number, index: number): () => number {
  let s = (Math.imul(seed | 0, 0x9e3779b1) ^ Math.imul(index + 1, 0x85ebca6b)) >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
