import { fitMultiple, latticeFill, rotate } from '../geometry';
import { rect, type PatternDef, type Pt, type Tile } from '../types';

/**
 * Herringbone pair: a horizontal plank whose end butts into the side of a
 * vertical plank. Repeating the pair along (s, s) and (l, −l) fills the plane.
 * `planks` > 1 splits each plank lengthways (double / triple herringbone).
 */
function herringbonePair(l: number, s: number, planks: number): Tile[] {
  const tiles: Tile[] = [];
  const p = s / planks;
  for (let i = 0; i < planks; i++) {
    tiles.push(rect(0, i * p, l, p)); // horizontal
    tiles.push(rect(l + i * p, s - l, p, l)); // vertical
  }
  return tiles;
}

/**
 * 45° herringbone: the pair turned 45°, so the zig-zag runs straight across.
 * Turned, the lattice becomes rectangular for any plank size: no fitting needed.
 */
function herringbone45(id: string, name: string, planks: number, tileH: number): PatternDef {
  return {
    id,
    name,
    category: 'Parquetry',
    defaults: { rows: 2, cols: planks === 1 ? 8 : 4, tileW: 400, tileH },
    generate({ w, h, rows, cols }) {
      const s = h * planks;
      const motif = herringbonePair(w, s, planks).map((t) => rotate(t, -45));
      const tx = Math.SQRT2 * s;
      const ty = Math.SQRT2 * w;
      const width = cols * tx;
      const height = rows * ty;
      return { width, height, tiles: latticeFill(motif, [tx, 0], [0, ty], width, height) };
    },
  };
}

export const herringbone = herringbone45('herringbone', 'Herringbone', 1, 100);
export const doubleHerringbone = herringbone45('double-herringbone', 'Double Herringbone', 2, 60);

/** 90° herringbone: planks run square to the edges. Length must be a whole multiple of width. */
export const herringbone90: PatternDef = {
  id: 'herringbone-90',
  name: 'Herringbone 90°',
  category: 'Parquetry',
  fit: (w, h) => [fitMultiple(w, h, 2), h],
  defaults: { rows: 1, cols: 1, tileW: 290, tileH: 90 },
  generate({ w, h, rows, cols }) {
    const motif = herringbonePair(w, h, 1);
    const t1: Pt = [h, h];
    const t2: Pt = [w, -w];
    // With w = k·h, (2w, 0) and (0, 2w) are lattice vectors: a square repeat.
    const width = cols * 2 * w;
    const height = rows * 2 * w;
    return { width, height, tiles: latticeFill(motif, t1, t2, width, height) };
  },
};
