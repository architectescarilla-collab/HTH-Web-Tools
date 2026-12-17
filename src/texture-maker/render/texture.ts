import { getPattern } from '../patterns';
import type { PatternOutput, Tile } from '../patterns/types';
import type { TextureState } from '../state';

export interface Layout extends PatternOutput {
  /** Tile face sizes actually used, after the pattern's fit rule (mm). */
  tileW: number;
  tileH: number;
  /** True when the fit rule changed the user's width or height. */
  adjusted: boolean;
}

/** Lay out one seamless repeat for the current settings (all in mm). */
export function layout(s: TextureState): Layout {
  const j = s.joint.size;
  const p = getPattern(s.patternId);
  let w = s.tileW + j;
  let h = s.tileH + j;
  if (p.fit) [w, h] = p.fit(w, h);
  const tileW = round2(w - j);
  const tileH = round2(h - j);
  return {
    ...p.generate({ w, h, rows: s.rows, cols: s.cols }),
    tileW,
    tileH,
    adjusted: Math.abs(tileW - s.tileW) > 0.01 || Math.abs(tileH - s.tileH) > 0.01,
  };
}

const round2 = (v: number) => Math.round(v * 100) / 100;

/** Largest canvas side we will allocate (browser limits and memory). */
export const MAX_PX = 8192;

/**
 * Draw one seamless repeat onto a canvas, `pxW` pixels wide.
 * Height follows the repeat's aspect ratio.
 */
export function renderTexture(
  s: TextureState,
  pxW: number,
  out: HTMLCanvasElement = document.createElement('canvas'),
): HTMLCanvasElement {
  const rep = layout(s);
  const scale = Math.min(pxW / rep.width, MAX_PX / rep.width, MAX_PX / rep.height);
  out.width = Math.max(1, Math.round(rep.width * scale));
  out.height = Math.max(1, Math.round(rep.height * scale));

  const ctx = out.getContext('2d')!;
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  // Scale x and y separately so the repeat fills whole pixels exactly:
  // a fraction of a pixel left over would show as a seam when tiled.
  ctx.scale(out.width / rep.width, out.height / rep.height);

  const j = s.joint.size;
  // With no joint, fill the gaps behind tiles with the tile colour so
  // anti-aliased edges don't show a hairline.
  ctx.fillStyle = j > 0 ? s.joint.color : s.material.color;
  ctx.fillRect(0, 0, rep.width, rep.height);

  const copies = wrappedCopies(rep, j / 2 + 1);

  // 1. Tile faces, then any light/shadow a pattern asks for (e.g. Cubic).
  for (const { tile, dx, dy } of copies) {
    tracePath(ctx, tile, dx, dy);
    ctx.fillStyle = s.material.color;
    ctx.fill();
    if (tile.shade) {
      ctx.fillStyle = tile.shade > 0
        ? `rgba(255,255,255,${tile.shade})`
        : `rgba(0,0,0,${-tile.shade})`;
      ctx.fill();
    }
  }

  // 2. Joints: a stroke centred on every tile edge. Neighbouring tiles each
  //    give half, so the gap between faces is exactly one joint wide.
  if (j > 0) {
    ctx.strokeStyle = s.joint.color;
    ctx.lineWidth = j;
    ctx.lineJoin = 'miter';
    ctx.miterLimit = 10;
    ctx.beginPath();
    for (const { tile, dx, dy } of copies) tracePath(ctx, tile, dx, dy, false);
    ctx.stroke();
  }

  return out;
}

export interface Placed {
  tile: Tile;
  dx: number;
  dy: number;
}

/**
 * Each tile plus every copy of it shifted by whole repeats that reaches into
 * the repeat. `margin` (mm) keeps tiles just outside whose joint stroke still
 * spills in: it should be at least half the joint.
 */
export function wrappedCopies(rep: PatternOutput, margin = 1): Placed[] {
  const out: Placed[] = [];
  const W = rep.width;
  const H = rep.height;
  for (const tile of rep.tiles) {
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const [x, y] of tile.pts) {
      if (x < x0) x0 = x;
      if (x > x1) x1 = x;
      if (y < y0) y0 = y;
      if (y > y1) y1 = y;
    }
    // Tiles can be larger than a small repeat, so work out the range of shifts.
    const oxMin = Math.ceil((-margin - x1) / W);
    const oxMax = Math.floor((W + margin - x0) / W);
    const oyMin = Math.ceil((-margin - y1) / H);
    const oyMax = Math.floor((H + margin - y0) / H);
    for (let oy = oyMin; oy <= oyMax; oy++) {
      for (let ox = oxMin; ox <= oxMax; ox++) out.push({ tile, dx: ox * W, dy: oy * H });
    }
  }
  return out;
}

export function tracePath(
  ctx: CanvasRenderingContext2D,
  tile: Tile,
  dx: number,
  dy: number,
  fresh = true,
) {
  if (fresh) ctx.beginPath();
  tile.pts.forEach(([x, y], i) => (i === 0 ? ctx.moveTo(x + dx, y + dy) : ctx.lineTo(x + dx, y + dy)));
  ctx.closePath();
}
