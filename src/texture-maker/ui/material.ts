import {
  clearStoredImage,
  decodeImage,
  getMaterialImage,
  setMaterialImage,
  storeImageFile,
  type MaterialImage,
} from '../material-image';
import type { ImageMode, TextureState } from '../state';

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;

/** Starting real-world width for a newly uploaded sample. */
const DEFAULT_IMAGE_WIDTH_MM = 600;

interface Api {
  get(): TextureState;
  /** Replace the state; `commit` also rewrites the inputs (after a field is left). */
  set(next: TextureState, commit?: boolean): void;
}

/**
 * The Material section's Solid / Upload switch and everything under Upload:
 * drop zone, file picker, image card, layout mode, image width and Shuffle.
 */
export function bindMaterial(api: Api) {
  const el = {
    tabs: [...document.querySelectorAll<HTMLButtonElement>('[data-material]')],
    solid: $('solid-fields'),
    upload: $('upload-fields'),
    drop: $<HTMLLabelElement>('dropzone'),
    dropTitle: document.querySelector<HTMLSpanElement>('.dropzone__title')!,
    file: $<HTMLInputElement>('image-input'),
    card: $('image-card'),
    thumb: $<HTMLImageElement>('image-thumb'),
    name: $('image-name'),
    size: $('image-size'),
    replace: $<HTMLButtonElement>('image-replace'),
    remove: $<HTMLButtonElement>('image-remove'),
    error: $<HTMLParagraphElement>('image-error'),
    options: $('image-options'),
    options2: $('image-options-2'),
    modes: [...document.querySelectorAll<HTMLButtonElement>('[data-mode]')],
    widthField: $('image-width-field'),
    width: $<HTMLInputElement>('image-width'),
    shuffle: $<HTMLButtonElement>('shuffle'),
  };

  let loading = false;

  function setKind(kind: 'solid' | 'upload') {
    const s = api.get();
    api.set({ ...s, material: { ...s.material, kind } }, true);
  }

  async function loadFile(file: File) {
    showError('');
    loading = true;
    sync();
    try {
      const img = await decodeImage(file, file.name);
      setMaterialImage(img);
      void storeImageFile(file, file.name);
      const s = api.get();
      const prev = s.material.image;
      api.set(
        {
          ...s,
          material: {
            ...s.material,
            kind: 'upload',
            image: {
              name: file.name,
              widthMm: prev?.widthMm ?? DEFAULT_IMAGE_WIDTH_MM,
              mode: prev?.mode ?? 'continuous',
            },
          },
        },
        true,
      );
    } catch (e) {
      showError((e as Error).message);
    } finally {
      loading = false;
      sync();
    }
  }

  function showError(msg: string) {
    el.error.textContent = msg;
    el.error.hidden = !msg;
  }

  // Solid / Upload tabs.
  for (const tab of el.tabs) {
    tab.addEventListener('click', () => setKind(tab.dataset.material as 'solid' | 'upload'));
  }

  // Browse / replace / remove.
  el.file.addEventListener('change', () => {
    const f = el.file.files?.[0];
    if (f) void loadFile(f);
    el.file.value = ''; // let the same file be picked again
  });
  el.replace.addEventListener('click', () => el.file.click());
  el.remove.addEventListener('click', () => {
    setMaterialImage(null);
    void clearStoredImage();
    showError('');
    const s = api.get();
    api.set({ ...s, material: { ...s.material, image: null } }, true);
  });

  // Drag an image anywhere onto the page.
  let depth = 0;
  const hasFiles = (e: DragEvent) => [...(e.dataTransfer?.types ?? [])].includes('Files');
  window.addEventListener('dragenter', (e) => {
    if (!hasFiles(e)) return;
    depth++;
    document.body.classList.add('is-dragging');
  });
  window.addEventListener('dragleave', () => {
    depth = Math.max(0, depth - 1);
    if (!depth) document.body.classList.remove('is-dragging');
  });
  window.addEventListener('dragover', (e) => {
    if (hasFiles(e)) e.preventDefault();
  });
  window.addEventListener('drop', (e) => {
    if (!hasFiles(e)) return;
    e.preventDefault();
    depth = 0;
    document.body.classList.remove('is-dragging');
    const f = e.dataTransfer?.files[0];
    if (f) void loadFile(f);
  });

  // Layout mode.
  for (const b of el.modes) {
    b.addEventListener('click', () => {
      const s = api.get();
      if (!s.material.image) return;
      const mode = b.dataset.mode as ImageMode;
      api.set({ ...s, material: { ...s.material, image: { ...s.material.image, mode } } }, true);
    });
  }

  // Image width: live while typing, tidied when the field is left.
  const readWidth = (commit: boolean) => {
    const s = api.get();
    const v = parseFloat(el.width.value);
    if (!s.material.image || !Number.isFinite(v)) return;
    api.set({ ...s, material: { ...s.material, image: { ...s.material.image, widthMm: v } } }, commit);
  };
  el.width.addEventListener('input', () => readWidth(false));
  el.width.addEventListener('change', () => readWidth(true));

  el.shuffle.addEventListener('click', () => {
    const s = api.get();
    api.set({ ...s, seed: Math.floor(Math.random() * 1e9) });
  });

  /** Show the fields that match the state. */
  function sync() {
    const s = api.get();
    const upload = s.material.kind === 'upload';
    for (const tab of el.tabs) {
      const on = tab.dataset.material === s.material.kind;
      tab.classList.toggle('is-active', on);
      tab.setAttribute('aria-selected', String(on));
    }
    el.solid.hidden = upload;
    el.upload.hidden = !upload;

    const img = getMaterialImage();
    const ready = Boolean(img && s.material.image);
    el.drop.hidden = ready && !loading;
    el.dropTitle.textContent = loading ? 'Opening image…' : 'Drop an image or click to browse';
    el.card.hidden = !ready || loading;
    el.options.hidden = !ready;
    el.options2.hidden = !ready;

    if (img && s.material.image) {
      el.thumb.src = thumbnail(img);
      el.name.textContent = s.material.image.name;
      el.name.title = s.material.image.name;
      el.size.textContent =
        img.width === img.originalWidth
          ? `${img.width} × ${img.height} px`
          : `${img.originalWidth} × ${img.originalHeight} px (using ${img.width} × ${img.height})`;
      const mode = s.material.image.mode;
      for (const b of el.modes) {
        const on = b.dataset.mode === mode;
        b.classList.toggle('is-active', on);
        b.setAttribute('aria-checked', String(on));
      }
      el.widthField.hidden = mode !== 'continuous';
      if (document.activeElement !== el.width) el.width.value = String(s.material.image.widthMm);
    }
  }

  return { sync };
}

const thumbs = new WeakMap<ImageBitmap, string>();

function thumbnail(img: MaterialImage): string {
  const hit = thumbs.get(img.bitmap);
  if (hit) return hit;
  const px = 96;
  const k = px / Math.min(img.width, img.height);
  const c = document.createElement('canvas');
  c.width = c.height = px;
  c.getContext('2d')!.drawImage(
    img.bitmap,
    (px - img.width * k) / 2,
    (px - img.height * k) / 2,
    img.width * k,
    img.height * k,
  );
  const url = c.toDataURL('image/jpeg', 0.85);
  thumbs.set(img.bitmap, url);
  return url;
}
