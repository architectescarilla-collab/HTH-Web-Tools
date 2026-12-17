import { rect, type PatternDef, type Tile } from '../types';

/** Stack bond: a plain grid, every joint lines up. */
export const stack: PatternDef = {
  id: 'stack',
  name: 'Stack',
  category: 'Brick Bond',
  defaults: { rows: 8, cols: 4, tileW: 300, tileH: 100 },
  generate({ w, h, rows, cols }) {
    const tiles: Tile[] = [];
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) tiles.push(rect(c * w, r * h, w, h));
    }
    return { width: cols * w, height: rows * h, tiles };
  },
};
