/** A point in millimetres. */
export type Pt = [number, number];

/** One brick / tile / paver: a closed polygon in millimetres. */
export interface Tile {
  pts: Pt[];
}

export type PatternCategory =
  | 'Brick Bond'
  | 'Paving'
  | 'Parquetry'
  | 'Geometric'
  | 'Organic'
  | 'Random'
  | 'Roofing';

/**
 * What a pattern generator receives.
 * `w` and `h` are the *module* size: the tile face plus one joint,
 * so tiles laid edge to edge leave exactly one joint between faces.
 */
export interface PatternInput {
  w: number;
  h: number;
  rows: number;
  cols: number;
}

/** What a pattern generator returns: one seamless repeat. */
export interface PatternOutput {
  /** Repeat width in mm. */
  width: number;
  /** Repeat height in mm. */
  height: number;
  /**
   * Tiles inside the repeat. A tile may cross the repeat's edge: the renderer
   * also draws it shifted by ±width / ±height, so it wraps around seamlessly.
   * Together the tiles must cover the repeat exactly once.
   */
  tiles: Tile[];
}

export interface PatternDef {
  id: string;
  name: string;
  category: PatternCategory;
  /** Rows must be a multiple of this to tile seamlessly (e.g. 2 for half bond). */
  rowStep?: number;
  /** Columns must be a multiple of this. */
  colStep?: number;
  /** Starting values when the pattern is picked. */
  defaults: { rows: number; cols: number; tileW: number; tileH: number };
  generate(input: PatternInput): PatternOutput;
}

/** Axis-aligned rectangle helper. */
export function rect(x: number, y: number, w: number, h: number): Tile {
  return {
    pts: [
      [x, y],
      [x + w, y],
      [x + w, y + h],
      [x, y + h],
    ],
  };
}
