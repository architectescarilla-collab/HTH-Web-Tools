/** A point in millimetres. */
export type Pt = [number, number];

/** One brick / tile / paver: a closed polygon in millimetres. */
export interface Tile {
  pts: Pt[];
  /** Optional light/shadow, -1 (darkest) to 1 (lightest), e.g. the faces of Cubic. */
  shade?: number;
}

export type PatternCategory =
  /** Only the None pattern: listed under "All categories", not in the filter. */
  | 'None'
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
  /**
   * No tiles: the material fills the texture, with no joints, rows/columns
   * or per-tile randomness (the None pattern).
   */
  plain?: boolean;
  /** Labels for the Width / Height fields when they mean something else (e.g. Large / Small). */
  sizeLabels?: [string, string];
  /**
   * Some patterns only repeat when the module sizes keep a whole-number ratio
   * (e.g. basketweave: length = 2 × width). Given module w/h, return the nearest
   * sizes that work. The app tells the user when it changes their numbers.
   */
  fit?(w: number, h: number): [number, number];
  /** Starting values when the pattern is picked (tile face sizes, joint excluded). */
  defaults: { rows: number; cols: number; tileW: number; tileH: number };
  generate(input: PatternInput): PatternOutput;
}

/** Axis-aligned rectangle helper. */
export function rect(x: number, y: number, w: number, h: number, shade?: number): Tile {
  return {
    pts: [
      [x, y],
      [x + w, y],
      [x + w, y + h],
      [x, y + h],
    ],
    shade,
  };
}
