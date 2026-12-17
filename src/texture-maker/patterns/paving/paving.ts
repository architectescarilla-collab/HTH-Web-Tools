import { fitMultiple, latticeFill } from '../geometry';
import { rect, type PatternDef, type Tile } from '../types';

/**
 * Hopscotch (pinwheel): large squares, each with a small square tucked into a corner.
 * Width = large square, Height = small square. The large one must be a whole
 * multiple of the small one for the pattern to repeat on a rectangle.
 */
export const hopscotch: PatternDef = {
  id: 'hopscotch',
  name: 'Hopscotch',
  category: 'Paving',
  sizeLabels: ['Large', 'Small'],
  fit: (w, h) => [fitMultiple(w, h, 2), h],
  defaults: { rows: 1, cols: 1, tileW: 590, tileH: 290 },
  generate({ w: a, h: b, rows, cols }) {
    const k = Math.round(a / b);
    const side = b * (k * k + 1); // smallest square repeat
    const motif = [rect(0, 0, a, a), rect(a, 0, b, b)];
    const width = cols * side;
    const height = rows * side;
    return { width, height, tiles: latticeFill(motif, [a, b], [-b, a], width, height) };
  },
};

/**
 * Windmill: four rectangles turning around a square.
 * Width = rectangle length, Height = rectangle width; the centre square is the difference.
 */
export const windmill: PatternDef = {
  id: 'windmill',
  name: 'Windmill',
  category: 'Paving',
  fit: (w, h) => [Math.max(w, h * 1.5), h],
  defaults: { rows: 3, cols: 3, tileW: 390, tileH: 190 },
  generate({ w: l, h: s, rows, cols }) {
    const o = l + s;
    const tiles: Tile[] = [];
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const x = c * o;
        const y = r * o;
        tiles.push(
          rect(x, y, l, s), // top
          rect(x + l, y, s, l), // right
          rect(x + s, y + l, l, s), // bottom
          rect(x, y + s, s, l), // left
          rect(x + s, y + s, l - s, l - s), // centre square
        );
      }
    }
    return { width: cols * o, height: rows * o, tiles };
  },
};
