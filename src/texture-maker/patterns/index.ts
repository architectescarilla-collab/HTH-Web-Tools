import type { PatternCategory, PatternDef } from './types';
import { stack } from './brick-bond/stack';
import { stretcher } from './brick-bond/stretcher';

/** Every pattern the app offers. Add a new one by importing it here. */
export const PATTERNS: PatternDef[] = [stack, stretcher];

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
  return PATTERNS.find((p) => p.id === id) ?? PATTERNS[0];
}

/** Round a row/column count up to the pattern's step so it tiles seamlessly. */
export function snapCount(value: number, step = 1): number {
  const v = Math.max(1, Math.round(value) || 1);
  return Math.ceil(v / step) * step;
}
