import { getPattern } from './patterns';
import { decodeImage, getMaterialImage, type MaterialImage } from './material-image';
import { layout, renderTexture } from './render/texture';
import { fromSaved, type TextureState } from './state';

export type ImageFormat = 'png' | 'jpg';

const mm = (v: number) => String(Math.round(v * 10) / 10);

/**
 * File name that carries the real-world size, so the texture can be scaled
 * correctly in Revit: HTH_<pattern>_<tile>mm_repeat-<repeat>mm
 */
export function fileBase(s: TextureState): string {
  const rep = layout(s);
  const p = getPattern(s.patternId);
  return `HTH_${p.id}_${mm(rep.tileW)}x${mm(rep.tileH)}mm_repeat-${mm(rep.width)}x${mm(rep.height)}mm`;
}

/** Real-world size of one repeat, in whole mm, as Revit's texture size wants it. */
export function repeatSizeMm(s: TextureState): { width: number; height: number } {
  const rep = layout(s);
  return { width: Math.round(rep.width * 10) / 10, height: Math.round(rep.height * 10) / 10 };
}

/** Render the texture at full size and encode it. Throws a user-facing Error on failure. */
export async function exportTexture(s: TextureState, pxW: number, format: ImageFormat): Promise<Blob> {
  // Let the browser paint the "Preparing…" state before the heavy work.
  await new Promise((r) => setTimeout(r, 30));
  const canvas = renderTexture(s, pxW);
  const blob = await new Promise<Blob | null>((resolve) =>
    canvas.toBlob(resolve, format === 'jpg' ? 'image/jpeg' : 'image/png', 0.92),
  );
  // Free the big canvas straight away.
  canvas.width = canvas.height = 0;
  if (!blob) throw new Error('The browser ran out of room for an image that large. Try a smaller size.');
  return blob;
}

export function download(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

// ---------- Settings files ----------

const APP = 'hth-texture-maker';
const VERSION = 1;
export const SETTINGS_EXT = '.hth-texture.json';

interface SettingsFile {
  app: typeof APP;
  version: number;
  savedAt: string;
  settings: TextureState;
  /** The uploaded image, embedded so the file works on any computer. */
  image: { name: string; type: string; data: string } | null;
}

const toDataUrl = (blob: Blob) =>
  new Promise<string>((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(r.result as string);
    r.onerror = () => reject(r.error);
    r.readAsDataURL(blob);
  });

/** Everything needed to reopen this texture later, including any uploaded image. */
export async function settingsFile(s: TextureState): Promise<Blob> {
  const img = s.material.kind === 'upload' && s.material.image ? getMaterialImage() : null;
  const body: SettingsFile = {
    app: APP,
    version: VERSION,
    savedAt: new Date().toISOString(),
    settings: s,
    image: img ? { name: img.name, type: img.file.type, data: await toDataUrl(img.file) } : null,
  };
  return new Blob([JSON.stringify(body, null, 2)], { type: 'application/json' });
}

/** Read a settings file. Throws a user-facing Error if it isn't one. */
export async function readSettingsFile(file: File): Promise<{ state: TextureState; image: MaterialImage | null }> {
  let data: SettingsFile;
  try {
    data = JSON.parse(await file.text());
  } catch {
    throw new Error('That file isn’t a Texture Maker settings file.');
  }
  if (!data || data.app !== APP || typeof data.settings !== 'object') {
    throw new Error('That file isn’t a Texture Maker settings file.');
  }
  if (data.version > VERSION) {
    throw new Error('That settings file is from a newer version of Texture Maker. Reload the page and try again.');
  }
  let image: MaterialImage | null = null;
  if (data.image?.data) {
    const blob = await (await fetch(data.image.data)).blob();
    image = await decodeImage(blob, data.image.name);
  }
  const state = fromSaved(data.settings);
  // Without its image, an upload falls back to the drop zone.
  if (!image) state.material = { ...state.material, image: null };
  return { state, image };
}
