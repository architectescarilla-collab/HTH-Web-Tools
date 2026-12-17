import { rect, type PatternDef } from './types';

/**
 * None: no tiles or joints. The material fills the whole texture, which is
 * Width × Height. Rows, columns and joints don't apply.
 */
export const none: PatternDef = {
  id: 'none',
  name: 'None',
  category: 'None',
  plain: true,
  defaults: { rows: 1, cols: 1, tileW: 1000, tileH: 1000 },
  generate({ w, h }) {
    return { width: w, height: h, tiles: [rect(0, 0, w, h)] };
  },
};
