import { getPattern, snapCount } from './patterns';

export interface SolidMaterial {
  kind: 'solid';
  color: string;
}

export type Material = SolidMaterial; // 'upload' arrives in Phase 3

export interface TextureState {
  patternId: string;
  rows: number;
  cols: number;
  /** Tile face size in mm (not counting the joint). */
  tileW: number;
  tileH: number;
  material: Material;
  joint: { size: number; color: string };
}

const STORAGE_KEY = 'hth-texture-maker:last';

export const LIMITS = {
  count: { min: 1, max: 100 },
  tile: { min: 5, max: 5000 },
  joint: { min: 0, max: 50 },
};

export function defaultState(): TextureState {
  const p = getPattern('stretcher');
  return {
    patternId: p.id,
    rows: p.defaults.rows,
    cols: p.defaults.cols,
    tileW: p.defaults.tileW,
    tileH: p.defaults.tileH,
    material: { kind: 'solid', color: '#b4593c' },
    joint: { size: 10, color: '#d9d4cc' },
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
  };
}

export function loadState(): TextureState {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) return normalise({ ...defaultState(), ...JSON.parse(raw) });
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
