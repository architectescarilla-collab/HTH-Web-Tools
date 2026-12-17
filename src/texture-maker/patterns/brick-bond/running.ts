import { rect, type PatternDef, type Tile } from '../types';

const BRICK = { tileW: 230, tileH: 76 };

/**
 * Running bonds: every course is shifted by `1/step` of a brick, so the
 * pattern repeats every `step` courses.
 */
function running(id: string, name: string, step: number): PatternDef {
  return {
    id,
    name,
    category: 'Brick Bond',
    rowStep: step,
    defaults: { rows: step * Math.ceil(8 / step), cols: 4, ...BRICK },
    generate({ w, h, rows, cols }) {
      const tiles: Tile[] = [];
      for (let r = 0; r < rows; r++) {
        const offset = ((r % step) * w) / step;
        // The last brick of an offset course runs past the right edge;
        // the renderer wraps it back onto the left.
        for (let c = 0; c < cols; c++) tiles.push(rect(offset + c * w, r * h, w, h));
      }
      return { width: cols * w, height: rows * h, tiles };
    },
  };
}

export const stretcher = running('stretcher', 'Stretcher', 2);
export const thirdRunning = running('third-running', '⅓ Running', 3);
export const quarterRunning = running('quarter-running', '¼ Running', 4);
