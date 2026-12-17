import { fitMultiple, poly, translate } from '../geometry';
import { rect, type PatternDef, type Tile } from '../types';

/**
 * Chevron: planks cut at 45° so they meet in a straight line, forming V shapes.
 * Each V is two columns: one of planks rising to the right, one falling.
 */
export const chevron: PatternDef = {
  id: 'chevron',
  name: 'Chevron',
  category: 'Parquetry',
  defaults: { rows: 6, cols: 2, tileW: 600, tileH: 100 },
  generate({ w, h, rows, cols }) {
    const c = w / Math.SQRT2; // column width
    const v = h * Math.SQRT2; // height of the 45° cut
    const up = poly([[0, 0], [c, -c], [c, v - c], [0, v]]);
    const down = poly([[c, -c], [2 * c, 0], [2 * c, v], [c, v - c]]);
    const tiles: Tile[] = [];
    for (let r = 0; r < rows; r++) {
      for (let i = 0; i < cols; i++) {
        tiles.push(translate(up, i * 2 * c, r * v), translate(down, i * 2 * c, r * v));
      }
    }
    return { width: cols * 2 * c, height: rows * v, tiles };
  },
};

/**
 * Basketweave: square blocks of parallel planks, alternating direction like a
 * chequerboard. Plank length must be a whole multiple of its width.
 */
export const basketweave: PatternDef = {
  id: 'basketweave',
  name: 'Basketweave',
  category: 'Parquetry',
  rowStep: 2,
  colStep: 2,
  fit: (w, h) => [fitMultiple(w, h, 2), h],
  defaults: { rows: 4, cols: 4, tileW: 190, tileH: 90 },
  generate({ w, h, rows, cols }) {
    const n = Math.round(w / h);
    const tiles: Tile[] = [];
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const x = c * w;
        const y = r * w;
        for (let k = 0; k < n; k++) {
          tiles.push((r + c) % 2 ? rect(x + k * h, y, h, w) : rect(x, y + k * h, w, h));
        }
      }
    }
    return { width: cols * w, height: rows * w, tiles };
  },
};
