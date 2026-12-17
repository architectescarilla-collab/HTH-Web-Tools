import { arc, poly, translate } from '../geometry';
import type { PatternDef, Tile } from '../types';

/** Lay a shape in offset rows: odd rows shift half a tile; rows are `pitch` apart. */
function offsetRows(shapes: Tile[], w: number, pitch: number, rows: number, cols: number): Tile[] {
  const tiles: Tile[] = [];
  for (let r = 0; r < rows; r++) {
    const off = r % 2 ? w / 2 : 0;
    for (let c = 0; c < cols; c++) {
      for (const s of shapes) tiles.push(translate(s, off + c * w, r * pitch));
    }
  }
  return tiles;
}

/** Pointy-top hexagon corners, w wide (flat to flat) and h tall (point to point). */
const hexPts = (w: number, h: number) =>
  [
    [w / 2, 0],
    [w, h / 4],
    [w, (3 * h) / 4],
    [w / 2, h],
    [0, (3 * h) / 4],
    [0, h / 4],
  ] as [number, number][];

// A regular hexagon 200 mm across the flats is 231 mm point to point.
const HEX = { tileW: 200, tileH: 231 };

export const hexagonal: PatternDef = {
  id: 'hexagonal',
  name: 'Hexagonal',
  category: 'Geometric',
  rowStep: 2,
  defaults: { rows: 6, cols: 5, ...HEX },
  generate({ w, h, rows, cols }) {
    return {
      width: cols * w,
      height: (rows * 3 * h) / 4,
      tiles: offsetRows([poly(hexPts(w, h))], w, (3 * h) / 4, rows, cols),
    };
  },
};

/** Cubic (tumbling blocks): each hexagon split into three rhombi, shaded like a cube. */
export const cubic: PatternDef = {
  id: 'cubic',
  name: 'Cubic',
  category: 'Geometric',
  rowStep: 2,
  defaults: { rows: 6, cols: 5, ...HEX },
  generate({ w, h, rows, cols }) {
    const [top, tr, br, bottom, bl, tl] = hexPts(w, h);
    const c: [number, number] = [w / 2, h / 2];
    const faces = [
      poly([top, tr, c, tl], 0.35),
      poly([tl, c, bottom, bl], 0),
      poly([c, tr, br, bottom], -0.35),
    ];
    return {
      width: cols * w,
      height: (rows * 3 * h) / 4,
      tiles: offsetRows(faces, w, (3 * h) / 4, rows, cols),
    };
  },
};

export const diamond: PatternDef = {
  id: 'diamond',
  name: 'Diamond',
  category: 'Geometric',
  rowStep: 2,
  defaults: { rows: 8, cols: 5, tileW: 200, tileH: 300 },
  generate({ w, h, rows, cols }) {
    const d = poly([
      [w / 2, 0],
      [w, h / 2],
      [w / 2, h],
      [0, h / 2],
    ]);
    return { width: cols * w, height: (rows * h) / 2, tiles: offsetRows([d], w, h / 2, rows, cols) };
  },
};

/**
 * Fishscale: a rounded bottom, with the top edge formed by the two scales above.
 * Width = scale width, Height = scale height (tip to bottom).
 */
export const fishscale: PatternDef = {
  id: 'fishscale',
  name: 'Fishscale',
  category: 'Geometric',
  rowStep: 2,
  defaults: { rows: 8, cols: 5, tileW: 190, tileH: 190 },
  generate({ w, h, rows, cols }) {
    const rx = w / 2;
    const ry = h / 2;
    const scale = poly([
      // Bottom half-ellipse, left point → bottom → right point.
      ...arc(rx, ry, rx, ry, Math.PI, 0, 24),
      // Up the right side, along the scale above-right (centred at (w, 0)).
      ...arc(w, 0, rx, ry, Math.PI / 2, Math.PI, 12),
      // Down the left side, along the scale above-left (centred at (0, 0)).
      ...arc(0, 0, rx, ry, 0, Math.PI / 2, 12),
    ]);
    return { width: cols * w, height: rows * ry, tiles: offsetRows([scale], w, ry, rows, cols) };
  },
};
