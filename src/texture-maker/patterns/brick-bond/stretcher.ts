import { rect, type PatternDef, type Tile } from '../types';

/** Stretcher (running) bond: each course shifted by half a brick. */
export const stretcher: PatternDef = {
  id: 'stretcher',
  name: 'Stretcher',
  category: 'Brick Bond',
  rowStep: 2,
  defaults: { rows: 8, cols: 4, tileW: 230, tileH: 76 },
  generate({ w, h, rows, cols }) {
    const tiles: Tile[] = [];
    for (let r = 0; r < rows; r++) {
      const offset = r % 2 === 1 ? w / 2 : 0;
      // The last brick of an offset course runs past the right edge;
      // the renderer wraps it back onto the left.
      for (let c = 0; c < cols; c++) tiles.push(rect(offset + c * w, r * h, w, h));
    }
    return { width: cols * w, height: rows * h, tiles };
  },
};
