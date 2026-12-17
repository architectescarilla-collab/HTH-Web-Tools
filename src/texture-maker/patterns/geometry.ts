import type { Pt, Tile } from './types';

export function poly(pts: Pt[], shade?: number): Tile {
  return { pts, shade };
}

export function translate(t: Tile, dx: number, dy: number): Tile {
  return { ...t, pts: t.pts.map(([x, y]) => [x + dx, y + dy] as Pt) };
}

/** Rotate about the origin by `deg` degrees (positive = clockwise on screen, y points down). */
export function rotate(t: Tile, deg: number): Tile {
  const a = (deg * Math.PI) / 180;
  const c = Math.cos(a);
  const s = Math.sin(a);
  return { ...t, pts: t.pts.map(([x, y]) => [x * c - y * s, x * s + y * c] as Pt) };
}

/** Points along an elliptical arc, from angle a0 to a1 (radians), excluding the end point. */
export function arc(
  cx: number,
  cy: number,
  rx: number,
  ry: number,
  a0: number,
  a1: number,
  segments = 16,
): Pt[] {
  const out: Pt[] = [];
  for (let i = 0; i < segments; i++) {
    const a = a0 + ((a1 - a0) * i) / segments;
    out.push([cx + rx * Math.cos(a), cy + ry * Math.sin(a)]);
  }
  return out;
}

/** Modulo that is always positive. */
const mod = (v: number, m: number) => ((v % m) + m) % m;

/**
 * Fill a `width` × `height` repeat with copies of `motif` placed on the lattice
 * spanned by `t1` and `t2`. The repeat's edges must themselves be lattice vectors
 * (the caller guarantees this), so the result tiles seamlessly.
 * Copies are anchored inside the repeat; parts that stick out are wrapped by the renderer.
 */
export function latticeFill(motif: Tile[], t1: Pt, t2: Pt, width: number, height: number): Tile[] {
  const det = t1[0] * t2[1] - t1[1] * t2[0];
  const count = Math.round(Math.abs((width * height) / det));
  // Convert the repeat's corners to lattice coordinates to bound the search.
  const inv = (x: number, y: number): Pt => [
    (x * t2[1] - y * t2[0]) / det,
    (t1[0] * y - t1[1] * x) / det,
  ];
  const corners = [inv(0, 0), inv(width, 0), inv(0, height), inv(width, height)];
  const aMin = Math.floor(Math.min(...corners.map((c) => c[0]))) - 1;
  const aMax = Math.ceil(Math.max(...corners.map((c) => c[0]))) + 1;
  const bMin = Math.floor(Math.min(...corners.map((c) => c[1]))) - 1;
  const bMax = Math.ceil(Math.max(...corners.map((c) => c[1]))) + 1;

  const seen = new Set<string>();
  const out: Tile[] = [];
  const eps = 1e-6 * Math.max(width, height);
  for (let a = aMin; a <= aMax; a++) {
    for (let b = bMin; b <= bMax; b++) {
      // Wrap the anchor into the repeat and de-duplicate.
      let x = mod(a * t1[0] + b * t2[0], width);
      let y = mod(a * t1[1] + b * t2[1], height);
      if (width - x < eps) x = 0;
      if (height - y < eps) y = 0;
      const key = `${Math.round(x / eps)},${Math.round(y / eps)}`;
      if (seen.has(key)) continue;
      seen.add(key);
      for (const t of motif) out.push(translate(t, x, y));
      if (seen.size === count) return out;
    }
  }
  return out;
}

/** Round `long` to the nearest whole multiple of `short` (at least `min` times). */
export function fitMultiple(long: number, short: number, min: number): number {
  return Math.max(min, Math.round(long / short)) * short;
}
