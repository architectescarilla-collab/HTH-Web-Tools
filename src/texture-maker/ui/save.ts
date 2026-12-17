import {
  SETTINGS_EXT,
  download,
  exportTexture,
  fileBase,
  readSettingsFile,
  repeatSizeMm,
  settingsFile,
  type ImageFormat,
} from '../export';
import { clearStoredImage, setMaterialImage, storeImageFile } from '../material-image';
import { MAX_PX, outputSize } from '../render/texture';
import type { TextureState } from '../state';
import { attachPopover } from './popover';

interface Api {
  get(): TextureState;
  /** Replace everything with settings opened from a file. */
  load(next: TextureState): void;
}

const SIZES = [1024, 2048, 4096, 8192];

/**
 * The Save pop-over: download the texture image (PNG or JPG, chosen width,
 * real size in the file name), show the size to enter in Revit, and save /
 * open settings files.
 */
export class SavePopover {
  private root: HTMLDivElement;
  private format: ImageFormat = 'png';
  private q = <T extends HTMLElement>(sel: string) => this.root.querySelector(sel) as T;

  constructor(
    private trigger: HTMLButtonElement,
    private api: Api,
  ) {
    this.root = document.createElement('div');
    this.root.className = 'popover popover--save';
    this.root.hidden = true;
    this.root.setAttribute('role', 'dialog');
    this.root.setAttribute('aria-label', 'Save');
    this.root.innerHTML = `
      <header class="popover__head">
        <h2 class="popover__title">Save</h2>
        <span></span>
        <button type="button" class="picker__close" data-close aria-label="Close">✕</button>
      </header>
      <div class="popover__body">
        <div class="field">
          <span class="label">Format</span>
          <div class="segmented segmented--small" role="radiogroup" aria-label="Format">
            <button type="button" class="segmented__btn" data-format="png" role="radio">PNG</button>
            <button type="button" class="segmented__btn" data-format="jpg" role="radio">JPG</button>
          </div>
        </div>
        <div class="pair">
          <label class="field">
            <span class="label">Width</span>
            <select class="input" data-size>
              ${SIZES.map((v) => `<option value="${v}">${v} px</option>`).join('')}
              <option value="custom">Custom…</option>
            </select>
          </label>
          <label class="field" data-custom-field hidden>
            <span class="label">Custom</span>
            <span class="unit-input">
              <input class="input input--num" type="number" min="64" max="${MAX_PX}" step="1" data-custom />
              <span class="unit">px</span>
            </span>
          </label>
        </div>
        <p class="hint" data-px></p>

        <div class="revit">
          <span class="label">Revit texture size</span>
          <div class="revit__row">
            <span class="revit__value" data-revit></span>
            <button type="button" class="link-btn" data-copy>Copy</button>
          </div>
          <p class="popover__note">Enter this as the image's Width and Height in the Revit material, so one repeat is drawn at real size. It's also in the file name.</p>
        </div>

        <button type="button" class="btn btn--blue" data-download>Download</button>
        <p class="hint is-error" data-error hidden></p>

        <hr class="popover__rule" />

        <div class="field">
          <span class="label">Settings</span>
          <p class="popover__note">Save these settings to reopen or share later. Any uploaded image is included in the file.</p>
          <div class="settings-row">
            <button type="button" class="btn btn--outline" data-save-settings>Save settings</button>
            <button type="button" class="btn btn--outline" data-open-settings>Open…</button>
            <input type="file" accept=".json,application/json" data-settings-input hidden />
          </div>
          <p class="hint" data-settings-msg hidden></p>
        </div>
      </div>`;
    document.body.append(this.root);

    attachPopover(this.root, trigger, { onOpen: () => this.sync(), place: () => this.place() });

    for (const b of this.root.querySelectorAll<HTMLButtonElement>('[data-format]')) {
      b.addEventListener('click', () => {
        this.format = b.dataset.format as ImageFormat;
        this.sync();
      });
    }
    const size = this.q<HTMLSelectElement>('[data-size]');
    size.value = '2048';
    size.addEventListener('change', () => {
      if (size.value === 'custom') {
        const custom = this.q<HTMLInputElement>('[data-custom]');
        if (!custom.value) custom.value = '3000';
      }
      this.sync();
    });
    this.q<HTMLInputElement>('[data-custom]').addEventListener('input', () => this.sync());
    this.q('[data-copy]').addEventListener('click', () => this.copyRevit());
    this.q('[data-download]').addEventListener('click', () => void this.downloadImage());
    this.q('[data-save-settings]').addEventListener('click', () => void this.saveSettings());
    const input = this.q<HTMLInputElement>('[data-settings-input]');
    this.q('[data-open-settings]').addEventListener('click', () => input.click());
    input.addEventListener('change', () => {
      const f = input.files?.[0];
      if (f) void this.openSettings(f);
      input.value = '';
    });
  }

  /** Requested width in px (clamped). */
  private widthPx(): number {
    const size = this.q<HTMLSelectElement>('[data-size]').value;
    const v = size === 'custom' ? parseInt(this.q<HTMLInputElement>('[data-custom]').value, 10) : Number(size);
    return Math.min(MAX_PX, Math.max(64, Number.isFinite(v) ? v : 2048));
  }

  sync() {
    const s = this.api.get();
    for (const b of this.root.querySelectorAll<HTMLButtonElement>('[data-format]')) {
      const on = b.dataset.format === this.format;
      b.classList.toggle('is-active', on);
      b.setAttribute('aria-checked', String(on));
    }
    this.q('[data-custom-field]').hidden = this.q<HTMLSelectElement>('[data-size]').value !== 'custom';

    const out = outputSize(s, this.widthPx());
    const mm = repeatSizeMm(s);
    const ppmm = out.width / mm.width;
    const capped = out.width < this.widthPx();
    this.q('[data-px]').textContent =
      `${out.width} × ${out.height} px · ${ppmm.toFixed(ppmm < 1 ? 2 : 1)} px per mm` +
      (capped ? ` · limited to ${MAX_PX} px on the long side` : '');
    this.q('[data-revit]').textContent = `${mm.width} × ${mm.height} mm`;
  }

  private place() {
    const b = this.trigger.getBoundingClientRect();
    const h = this.root.offsetHeight;
    this.root.style.top = `${Math.max(20, Math.min(b.bottom - h, window.innerHeight - h - 20))}px`;
  }

  private copyRevit() {
    const mm = repeatSizeMm(this.api.get());
    const btn = this.q<HTMLButtonElement>('[data-copy]');
    navigator.clipboard
      ?.writeText(`${mm.width} x ${mm.height} mm`)
      .then(() => {
        btn.textContent = 'Copied';
        setTimeout(() => (btn.textContent = 'Copy'), 1500);
      })
      .catch(() => {
        btn.textContent = 'Copy failed';
      });
  }

  private async downloadImage() {
    const btn = this.q<HTMLButtonElement>('[data-download]');
    const err = this.q<HTMLParagraphElement>('[data-error]');
    err.hidden = true;
    btn.disabled = true;
    btn.textContent = 'Preparing…';
    try {
      const s = this.api.get();
      const blob = await exportTexture(s, this.widthPx(), this.format);
      download(blob, `${fileBase(s)}.${this.format}`);
    } catch (e) {
      err.textContent = (e as Error).message || 'Something went wrong making the image.';
      err.hidden = false;
    } finally {
      btn.disabled = false;
      btn.textContent = 'Download';
    }
  }

  private async saveSettings() {
    const s = this.api.get();
    download(await settingsFile(s), `${fileBase(s)}${SETTINGS_EXT}`);
    this.settingsMsg('Settings saved to your Downloads folder.');
  }

  private async openSettings(file: File) {
    try {
      const { state, image } = await readSettingsFile(file);
      setMaterialImage(image);
      void (image ? storeImageFile(image.file, image.name) : clearStoredImage());
      this.api.load(state);
      this.sync();
      this.settingsMsg(`Opened ${file.name}.`);
    } catch (e) {
      this.settingsMsg((e as Error).message, true);
    }
  }

  private settingsMsg(text: string, error = false) {
    const msg = this.q<HTMLParagraphElement>('[data-settings-msg]');
    msg.textContent = text;
    msg.classList.toggle('is-error', error);
    msg.hidden = false;
  }
}
