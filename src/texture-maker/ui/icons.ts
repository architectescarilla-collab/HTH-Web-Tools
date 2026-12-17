import type { PatternDef } from '../patterns/types';
import { layout, renderTexture } from '../render/texture';
import { NO_ADJUSTMENTS, NO_TINT, type TextureState } from '../state';

const cache = new Map<string, string>();

/**
 * A round line-drawing of a pattern, drawn with the real pattern engine so
 * the icon always matches what the pattern produces. Returns a PNG data URL.
 */
export function patternIcon(p: PatternDef, px = 112): string {
  const key = `${p.id}@${px}`;
  const hit = cache.get(key);
  if (hit) return hit;

  const d = p.defaults;
  // Show about three tiles across, so the arrangement reads at a glance.
  const view = 3 * Math.max(d.tileW, d.tileH);
  const state: TextureState = {
    patternId: p.id,
    rows: d.rows,
    cols: d.cols,
    tileW: d.tileW,
    tileH: d.tileH,
    material: { kind: 'solid', color: '#f4f4f4', image: null },
    joint: { size: view / 40, color: '#2b2a2a' },
    adjust: { ...NO_ADJUSTMENTS },
    tint: NO_TINT,
    seed: 1,
  };
  const rep = layout(state);
  const pxPerMm = px / view;
  const tex = renderTexture(state, rep.width * pxPerMm);

  const c = document.createElement('canvas');
  c.width = c.height = px;
  const ctx = c.getContext('2d')!;
  ctx.beginPath();
  ctx.arc(px / 2, px / 2, px / 2, 0, Math.PI * 2);
  ctx.clip();
  const pat = ctx.createPattern(tex, 'repeat')!;
  // Offset slightly so the centre isn't always a joint crossing.
  pat.setTransform(
    new DOMMatrix()
      .translate(-px * 0.13, -px * 0.07)
      .scale((rep.width * pxPerMm) / tex.width, (rep.height * pxPerMm) / tex.height),
  );
  ctx.fillStyle = pat;
  ctx.fillRect(0, 0, px, px);

  const url = c.toDataURL('image/png');
  cache.set(key, url);
  return url;
}
