import type { PatternCategory, PatternDef } from './types';
import { none } from './none';
import { stack } from './brick-bond/stack';
import { stretcher, thirdRunning, quarterRunning } from './brick-bond/running';
import { flemish, english, common } from './brick-bond/headers';
import { herringbone, doubleHerringbone, herringbone90 } from './parquetry/herringbone';
import { chevron, basketweave } from './parquetry/chevron-basketweave';
import { hopscotch, windmill } from './paving/paving';
import { hexagonal, cubic, diamond, fishscale } from './geometric/geometric';

/** Every pattern the app offers, in picker order. Add a new one by importing it here. */
export const PATTERNS: PatternDef[] = [
  none,
  stack,
  stretcher,
  thirdRunning,
  quarterRunning,
  flemish,
  english,
  common,
  herringbone,
  doubleHerringbone,
  herringbone90,
  chevron,
  basketweave,
  hopscotch,
  windmill,
  hexagonal,
  cubic,
  diamond,
  fishscale,
];

export const CATEGORIES: PatternCategory[] = [
  'Brick Bond',
  'Paving',
  'Parquetry',
  'Geometric',
  'Organic',
  'Random',
  'Roofing',
];

export function getPattern(id: string): PatternDef {
  return PATTERNS.find((p) => p.id === id) ?? stack;
}

/** Joint actually used: plain patterns (None) have no joints. */
export function jointOf(patternId: string, joint: number): number {
  return getPattern(patternId).plain ? 0 : joint;
}

/** Round a row/column count up to the pattern's step so it tiles seamlessly. */
export function snapCount(value: number, step = 1): number {
  const v = Math.max(1, Math.round(value) || 1);
  return Math.ceil(v / step) * step;
}
