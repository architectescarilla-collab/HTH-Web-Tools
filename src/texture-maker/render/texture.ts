import { getPattern, jointOf } from '../patterns';
import type { PatternOutput, Tile } from '../patterns/types';
import { getMaterialImage, type MaterialImage } from '../material-image';
import type { TextureState } from '../state';
import { adjustHex, applyColorOp, colorOp } from './color';
import { tileFrame, tileRandom } from './frame';

/** Scratch canvas for image tile faces that need colour adjusting (reused between draws). */
let facesCanvas: HTMLCanvasElement | null = null;

export interface Layout extends PatternOutput {
  /** Tile face sizes actually used, after the pattern's fit rule (mm). */
  tileW: number;
  tileH: number;
  /** True when the fit rule changed the user's width or height. */
  adjusted: boolean;
}

/** Lay out one seamless repeat for the current settings (all in mm). */
export function layout(s: TextureState): Layout {
  const j = jointOf(s.patternId, s.joint.size);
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
 * Pixel size of a render `pxW` wide: height follows the repeat's shape,
 * and neither side may pass MAX_PX.
 */
export function outputSize(s: TextureState, pxW: number, rep: Layout = layout(s)) {
  const scale = Math.min(pxW / rep.width, MAX_PX / rep.width, MAX_PX / rep.height);
  return {
    width: Math.max(1, Math.round(rep.width * scale)),
    height: Math.max(1, Math.round(rep.height * scale)),
  };
}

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
  const size = outputSize(s, pxW, rep);
  out.width = size.width;
  out.height = size.height;

  const ctx = out.getContext('2d')!;
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  // Scale x and y separately so the repeat fills whole pixels exactly:
  // a fraction of a pixel left over would show as a seam when tiled.
  ctx.scale(out.width / rep.width, out.height / rep.height);

  const j = jointOf(s.patternId, s.joint.size);
  const img = s.material.kind === 'upload' && s.material.image ? getMaterialImage() : null;

  // Adjustments and tint apply to the tile faces only, never the joints.
  // A solid colour is adjusted directly; an image is adjusted pixel by pixel
  // on a separate layer, then laid onto the joints.
  const op = colorOp(s.adjust, s.tint);
  const solid = adjustHex(s.material.color, op);

  // With no joint, fill the gaps behind tiles with the tile colour so
  // anti-aliased edges don't show a hairline.
  const behind = img ? adjustHex(averageColor(img), op) : solid;
  ctx.fillStyle = j > 0 ? s.joint.color : behind;
  ctx.fillRect(0, 0, rep.width, rep.height);

  let fctx = ctx;
  const layered = Boolean(img && op);
  if (layered) {
    facesCanvas ??= document.createElement('canvas');
    facesCanvas.width = out.width;
    facesCanvas.height = out.height;
    fctx = facesCanvas.getContext('2d', { willReadFrequently: true })!;
    fctx.setTransform(ctx.getTransform());
  }
  const imgPattern = img ? fctx.createPattern(img.bitmap, 'repeat') : null;

  const copies = wrappedCopies(rep, j / 2 + 1);

  // 1. Tile faces, then any light/shadow a pattern asks for (e.g. Cubic).
  for (const { tile, index, dx, dy } of copies) {
    tracePath(fctx, tile, dx, dy);
    if (img && imgPattern) {
      // Every copy of a tile uses the same offsets (keyed by tile index),
      // so tiles that wrap across the repeat edge stay continuous.
      imgPattern.setTransform(imageTransform(img, s, tile, index, dx, dy));
      fctx.fillStyle = imgPattern;
    } else {
      fctx.fillStyle = solid;
    }
    fctx.fill();
    if (tile.shade) {
      fctx.fillStyle = tile.shade > 0
        ? `rgba(255,255,255,${tile.shade})`
        : `rgba(0,0,0,${-tile.shade})`;
      fctx.fill();
    }
  }

  if (layered && facesCanvas && op) {
    applyColorOp(facesCanvas, op);
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.drawImage(facesCanvas, 0, 0);
    ctx.restore();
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

/**
 * Where the image sits inside one tile: aligned with the tile's length,
 * turned 180° at random, and (continuous mode) shifted to a random spot.
 */
function imageTransform(
  img: MaterialImage,
  s: TextureState,
  tile: Tile,
  index: number,
  dx: number,
  dy: number,
): DOMMatrix {
  const opts = s.material.image!;
  if (getPattern(s.patternId).plain) {
    // None: one image over the whole texture, no random turn or offset.
    // Real size starts at the corner, so it repeats seamlessly when the
    // texture is a whole number of image widths/heights.
    const f = tileFrame(tile);
    if (opts.mode === 'fit') {
      const k = Math.max(f.length / img.width, f.width / img.height);
      return new DOMMatrix()
        .translate(dx + (f.length - img.width * k) / 2, dy + (f.width - img.height * k) / 2)
        .scale(k);
    }
    return new DOMMatrix().translate(dx, dy).scale(opts.widthMm / img.width);
  }
  const f = tileFrame(tile);
  const rnd = tileRandom(s.seed, index);
  const flip = rnd() < 0.5 ? 0 : 180;
  const m = new DOMMatrix()
    .translate(f.cx + dx, f.cy + dy)
    .rotate((f.angle * 180) / Math.PI + flip);
  if (opts.mode === 'fit') {
    // Cover the tile with the whole image, centred; any spare is used to vary the crop.
    const k = Math.max(f.length / img.width, f.width / img.height);
    const spareX = img.width * k - f.length;
    const spareY = img.height * k - f.width;
    return m
      .translate(-f.length / 2 - rnd() * spareX, -f.width / 2 - rnd() * spareY)
      .scale(k);
  }
  // Continuous: the image is a sample `widthMm` wide; pick a random spot in it.
  const k = opts.widthMm / img.width;
  return m.translate(-rnd() * img.width * k, -rnd() * img.height * k).scale(k);
}

const averages = new WeakMap<ImageBitmap, string>();

/** The image's average colour, for gaps behind tiles when there is no joint. */
function averageColor(img: MaterialImage): string {
  const hit = averages.get(img.bitmap);
  if (hit) return hit;
  const c = document.createElement('canvas');
  c.width = c.height = 1;
  const ctx = c.getContext('2d')!;
  ctx.drawImage(img.bitmap, 0, 0, 1, 1);
  const [r, g, b] = ctx.getImageData(0, 0, 1, 1).data;
  const css = '#' + [r, g, b].map((v) => v.toString(16).padStart(2, '0')).join('');
  averages.set(img.bitmap, css);
  return css;
}

export interface Placed {
  tile: Tile;
  /** Position of the tile in the pattern's list: the same for all its wrapped copies. */
  index: number;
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
  rep.tiles.forEach((tile, index) => {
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
      for (let ox = oxMin; ox <= oxMax; ox++) out.push({ tile, index, dx: ox * W, dy: oy * H });
    }
  });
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
