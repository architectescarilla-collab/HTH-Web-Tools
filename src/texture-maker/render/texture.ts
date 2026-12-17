import { getPattern } from '../patterns';
import type { PatternOutput, Tile } from '../patterns/types';
import type { TextureState } from '../state';

/** Lay out one seamless repeat for the current settings (all in mm). */
export function layout(s: TextureState): PatternOutput {
  const j = s.joint.size;
  return getPattern(s.patternId).generate({
    w: s.tileW + j,
    h: s.tileH + j,
    rows: s.rows,
    cols: s.cols,
  });
}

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

  const copies = wrappedCopies(rep);

  // 1. Tile faces.
  ctx.fillStyle = s.material.color;
  for (const { tile, dx, dy } of copies) {
    tracePath(ctx, tile, dx, dy);
    ctx.fill();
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

interface Placed {
  tile: Tile;
  dx: number;
  dy: number;
}

/**
 * Each tile plus its copies shifted by one repeat in every direction,
 * keeping only those that reach into the repeat (with a joint's margin).
 */
function wrappedCopies(rep: PatternOutput): Placed[] {
  const out: Placed[] = [];
  const m = 1; // mm margin so strokes on the boundary are kept
  for (const tile of rep.tiles) {
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const [x, y] of tile.pts) {
      if (x < x0) x0 = x;
      if (x > x1) x1 = x;
      if (y < y0) y0 = y;
      if (y > y1) y1 = y;
    }
    for (const oy of [-1, 0, 1]) {
      for (const ox of [-1, 0, 1]) {
        const dx = ox * rep.width;
        const dy = oy * rep.height;
        if (x1 + dx < -m || x0 + dx > rep.width + m) continue;
        if (y1 + dy < -m || y0 + dy > rep.height + m) continue;
        out.push({ tile, dx, dy });
      }
    }
  }
  return out;
}

function tracePath(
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
