import { rect, type PatternDef, type Tile } from '../types';

// Bonds that mix stretchers (long face) with headers (brick end).
// A header module is half a stretcher module, so its face is (length − joint) / 2,
// which is how real bricks are sized.

const BRICK = { tileW: 230, tileH: 76 };

/** A course of headers, offset by a quarter brick (the "queen closer"). */
function headerCourse(tiles: Tile[], y: number, w: number, h: number, cols: number) {
  for (let c = 0; c < cols * 2; c++) tiles.push(rect(w / 4 + (c * w) / 2, y, w / 2, h));
}

function stretcherCourse(tiles: Tile[], y: number, w: number, h: number, cols: number, offset = 0) {
  for (let c = 0; c < cols; c++) tiles.push(rect(offset + c * w, y, w, h));
}

/** Flemish: stretcher and header alternate in every course; headers centre on the stretcher below. */
export const flemish: PatternDef = {
  id: 'flemish',
  name: 'Flemish',
  category: 'Brick Bond',
  rowStep: 2,
  defaults: { rows: 8, cols: 3, ...BRICK },
  generate({ w, h, rows, cols }) {
    const unit = w * 1.5; // one stretcher + one header
    const tiles: Tile[] = [];
    for (let r = 0; r < rows; r++) {
      const off = r % 2 ? w * 0.75 : 0;
      for (let c = 0; c < cols; c++) {
        const x = off + c * unit;
        tiles.push(rect(x, r * h, w, h), rect(x + w, r * h, w / 2, h));
      }
    }
    return { width: cols * unit, height: rows * h, tiles };
  },
};

/** English: a course of stretchers, then a course of headers. */
export const english: PatternDef = {
  id: 'english',
  name: 'English',
  category: 'Brick Bond',
  rowStep: 2,
  defaults: { rows: 8, cols: 4, ...BRICK },
  generate({ w, h, rows, cols }) {
    const tiles: Tile[] = [];
    for (let r = 0; r < rows; r++) {
      if (r % 2) headerCourse(tiles, r * h, w, h, cols);
      else stretcherCourse(tiles, r * h, w, h, cols);
    }
    return { width: cols * w, height: rows * h, tiles };
  },
};

/** Common (American): five courses of stretcher bond, then a header course. */
export const common: PatternDef = {
  id: 'common',
  name: 'Common',
  category: 'Brick Bond',
  rowStep: 6,
  defaults: { rows: 12, cols: 4, ...BRICK },
  generate({ w, h, rows, cols }) {
    const tiles: Tile[] = [];
    for (let r = 0; r < rows; r++) {
      const k = r % 6;
      if (k === 5) headerCourse(tiles, r * h, w, h, cols);
      else stretcherCourse(tiles, r * h, w, h, cols, k % 2 ? w / 2 : 0);
    }
    return { width: cols * w, height: rows * h, tiles };
  },
};
