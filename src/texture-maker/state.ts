import { getPattern, snapCount } from './patterns';

/** How an uploaded image is laid onto the tiles. */
export type ImageMode =
  /** The image is a material sample at real size; each tile shows a random part of it. */
  | 'continuous'
  /** Each tile shows the whole image, scaled to cover the tile. */
  | 'fit';

export interface Material {
  kind: 'solid' | 'upload';
  /** Solid colour (also shown while an upload is loading or missing). */
  color: string;
  /** Settings for the uploaded image. The pixels live in material-image.ts. */
  image: {
    name: string;
    /** Real-world width the image represents, in mm (continuous mode). */
    widthMm: number;
    mode: ImageMode;
  } | null;
}

export interface TextureState {
  patternId: string;
  rows: number;
  cols: number;
  /** Tile face size in mm (not counting the joint). */
  tileW: number;
  tileH: number;
  material: Material;
  joint: { size: number; color: string };
  /** Random seed for per-tile image offsets; Shuffle picks a new one. */
  seed: number;
}

const STORAGE_KEY = 'hth-texture-maker:last';

export const LIMITS = {
  count: { min: 1, max: 100 },
  tile: { min: 5, max: 5000 },
  joint: { min: 0, max: 50 },
  imageWidth: { min: 10, max: 20000 },
};

export function defaultState(): TextureState {
  const p = getPattern('stretcher');
  return {
    patternId: p.id,
    rows: p.defaults.rows,
    cols: p.defaults.cols,
    tileW: p.defaults.tileW,
    tileH: p.defaults.tileH,
    material: { kind: 'solid', color: '#b4593c', image: null },
    joint: { size: 10, color: '#d9d4cc' },
    seed: 1,
  };
}

const clamp = (v: number, min: number, max: number) =>
  Math.min(max, Math.max(min, Number.isFinite(v) ? v : min));

/** Bring any state (typed in, loaded, or stale) back inside valid limits. */
export function normalise(s: TextureState): TextureState {
  const p = getPattern(s.patternId);
  return {
    ...s,
    patternId: p.id,
    rows: clamp(snapCount(s.rows, p.rowStep), LIMITS.count.min, LIMITS.count.max),
    cols: clamp(snapCount(s.cols, p.colStep), LIMITS.count.min, LIMITS.count.max),
    tileW: clamp(s.tileW, LIMITS.tile.min, LIMITS.tile.max),
    tileH: clamp(s.tileH, LIMITS.tile.min, LIMITS.tile.max),
    joint: { ...s.joint, size: clamp(s.joint.size, LIMITS.joint.min, LIMITS.joint.max) },
    material: {
      ...s.material,
      image: s.material.image && {
        ...s.material.image,
        widthMm: clamp(s.material.image.widthMm, LIMITS.imageWidth.min, LIMITS.imageWidth.max),
      },
    },
    seed: Number.isFinite(s.seed) ? s.seed : 1,
  };
}

export function loadState(): TextureState {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const d = defaultState();
      const saved = JSON.parse(raw);
      // Older saves (Phase 1–2) have no `image` on the material.
      return normalise({ ...d, ...saved, material: { ...d.material, ...saved.material } });
    }
  } catch {
    /* ignore a corrupt or blocked store */
  }
  return defaultState();
}

export function saveState(s: TextureState): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(s));
  } catch {
    /* storage full or blocked: not fatal */
  }
}
