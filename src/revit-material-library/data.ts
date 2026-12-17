/** One texture map of a material, as written by scripts/build_revit_library.py. */
export interface MaterialMap {
  type: 'colour' | 'bump' | 'cutout';
  file: string;
  /** Original file, relative to the assets base. */
  url: string;
  /** Web JPG copy (max 2048 px), relative to the assets base. */
  preview: string;
  width: number;
  height: number;
  bytes: number;
  /** Real-world size of one repeat in mm, as set in Revit (null if unknown). */
  sizeMm: [number, number] | null;
}

export interface Material {
  id: string;
  name: string;
  cls: string;
  brand: string;
  colour: string;
  finish: string;
  category: string;
  description: string;
  tags: string[];
  /** What the material looks like on average (texture average or its colour). */
  swatch: [number, number, number];
  rgb: [number, number, number];
  appearanceRgb: [number, number, number] | null;
  glossiness: number | null;
  families: string[];
  maps: MaterialMap[];
  thumb: string;
  /** Added on load: the colour group used by the Colour filter. */
  colourGroup: ColourGroup;
}

/** Thumbnails and previews ship with the website (small, static). */
const STATIC_BASE = '/revit-material-library/assets';
/**
 * Original maps for downloading: Cloudflare R2 in production (VITE_LIBRARY_DOWNLOADS,
 * the bucket's public URL), served from HTH\_BIM\Textures by the dev server locally.
 */
const DOWNLOAD_BASE = ((import.meta.env.VITE_LIBRARY_DOWNLOADS as string | undefined) || '/library-assets').replace(/\/$/, '');
/** Changes every time the build script runs, so updated files aren't served from an old cache. */
let version = '';
const join = (base: string, rel: string) =>
  `${base}/${rel.split('/').map(encodeURIComponent).join('/')}${version ? `?v=${version}` : ''}`;
/** Thumbnail or preview (relative path from materials.json). */
export const assetUrl = (rel: string) => join(STATIC_BASE, rel);
/** Original map download (`maps/<file>` from materials.json). */
export const downloadUrl = (rel: string) => join(DOWNLOAD_BASE, rel);

export async function loadMaterials(): Promise<{ materials: Material[]; generated: string }> {
  const res = await fetch('/revit-material-library/materials.json');
  if (!res.ok) throw new Error(`Couldn’t load the material list (${res.status}).`);
  const data = (await res.json()) as { generated: string; materials: Omit<Material, 'colourGroup'>[] };
  version = (data.generated ?? '').replace(/\D/g, '');
  return {
    generated: data.generated,
    materials: data.materials.map((m) => {
      // Older data files have no swatch: fall back to the recorded colours.
      const swatch = m.swatch ?? m.appearanceRgb ?? m.rgb ?? [180, 180, 180];
      return { ...m, swatch, colourGroup: colourGroup(swatch) };
    }),
  };
}

// ---------- Colour groups ----------

export const COLOUR_GROUPS = [
  ['White', '#f4f2ee'], ['Grey', '#9a9a9a'], ['Black', '#262626'], ['Beige', '#d8c6a4'],
  ['Brown', '#7a5236'], ['Red', '#b8322e'], ['Orange', '#e07b2c'], ['Yellow', '#e8c53a'],
  ['Green', '#5c8a4a'], ['Blue', '#3a6db5'], ['Purple', '#7d55a8'], ['Pink', '#e48bb0'],
] as const;
export type ColourGroup = (typeof COLOUR_GROUPS)[number][0];

/** Put an RGB colour into one of the named groups above. */
export function colourGroup([r, g, b]: [number, number, number]): ColourGroup {
  const R = r / 255, G = g / 255, B = b / 255;
  const max = Math.max(R, G, B);
  const min = Math.min(R, G, B);
  const l = (max + min) / 2;
  const d = max - min;
  const s = d === 0 ? 0 : d / (1 - Math.abs(2 * l - 1));
  let h = 0;
  if (d) {
    if (max === R) h = 60 * (((G - B) / d) % 6);
    else if (max === G) h = 60 * ((B - R) / d + 2);
    else h = 60 * ((R - G) / d + 4);
  }
  if (h < 0) h += 360;

  if (l < 0.12) return 'Black';
  if (s < 0.3 && l > 0.6 && h >= 20 && h < 70) return 'Beige';
  if (s < 0.12) return l > 0.86 ? 'White' : l < 0.2 ? 'Black' : 'Grey';
  if (h >= 15 && h < 50) {
    if (l < 0.45) return 'Brown';
    if (s < 0.5) return 'Beige';
    return 'Orange';
  }
  if (h >= 50 && h < 70) return s < 0.35 ? 'Beige' : 'Yellow';
  if (h >= 70 && h < 170) return 'Green';
  if (h >= 170 && h < 255) return 'Blue';
  if (h >= 255 && h < 290) return 'Purple';
  // Dark magentas (cherry, merlot) read as red; light ones as pink.
  if (h >= 290 && h < 345) return l < 0.35 ? 'Red' : 'Pink';
  // Reds: muted dark ones (copper, rust) read as brown, very light ones as pink.
  if (s < 0.4 && l < 0.55) return 'Brown';
  return l > 0.72 ? 'Pink' : 'Red';
}

export const hex = (c: [number, number, number]) =>
  '#' + c.map((v) => v.toString(16).padStart(2, '0')).join('');

export function formatBytes(n: number): string {
  if (n < 1024 * 1024) return `${Math.max(1, Math.round(n / 1024))} KB`;
  return `${(n / 1024 / 1024).toFixed(n < 10 * 1024 * 1024 ? 1 : 0)} MB`;
}
