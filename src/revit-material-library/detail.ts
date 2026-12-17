import { storeImageFile } from '../texture-maker/material-image';
import { renderSphere, sphereTexturePxPerMm, type SphereView } from '../texture-maker/render/sphere';
import { loadState, saveState } from '../texture-maker/state';
import {
  assetUrl,
  downloadUrl,
  formatBytes,
  hex,
  variantLabel,
  type Base,
  type MaterialMap,
  type Variant,
} from './data';

const MAP_LABEL: Record<MaterialMap['type'], string> = { colour: 'Colour', bump: 'Bump', cutout: 'Cutout' };
const DEFAULT_MM: [number, number] = [600, 600];
const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);
type RGB = [number, number, number];

/**
 * The material view: a large 3D sphere (drag to turn) or flat tiled preview on
 * the left; the base's colours, the chosen colour's Revit details, maps and
 * downloads on the right. Neutral bases are coloured with each colour's tint,
 * and can preview any custom colour.
 */
export class MaterialDetail {
  private base: Base | null = null;
  private variant: Variant | null = null;
  private custom: string | null = null; // a "try any colour" hex, when chosen
  private mode: 'sphere' | 'plane' = 'sphere';
  private view: SphereView = { yaw: -0.5, pitch: -0.32 };
  /** The base map as loaded (one repeat). */
  private source: HTMLCanvasElement | null = null;
  /** Light and shade of the source (for tinting), and its average. */
  private lum: { data: Float32Array; mean: number } | null = null;
  /** What the preview shows: the source, tinted when the base is neutral. */
  private shown: HTMLCanvasElement | null = null;
  private rep: [number, number] = DEFAULT_MM;
  private texCache: { radius: number; data: ImageData } | null = null;
  private canvas!: HTMLCanvasElement;
  private frame = 0;
  private settle = 0;
  private loadToken = 0;

  constructor(
    private root: HTMLElement,
    private opts: { onClose: () => void; onVariant: (b: Base, v: Variant) => void },
  ) {
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && !this.root.hidden) this.close();
    });
    new ResizeObserver(() => this.draw()).observe(root);
  }

  open(b: Base, v: Variant) {
    this.base = b;
    this.variant = v;
    this.custom = null;
    this.source = this.shown = null;
    this.lum = null;
    this.texCache = null;
    this.root.innerHTML = this.template(b);
    this.root.hidden = false;
    this.canvas = this.root.querySelector('canvas')!;
    this.bind();
    this.setMode(this.mode);
    this.showVariant(v, false);
    void this.loadSource(b);
    this.root.querySelector<HTMLElement>('[data-close]')!.focus();
  }

  close() {
    this.root.hidden = true;
    this.root.innerHTML = '';
    this.base = this.variant = null;
    this.opts.onClose();
  }

  // ---------- Layout ----------

  private template(b: Base): string {
    const many = b.variants.length > 1;
    const swatches = many || b.tinted
      ? `<div class="variants">
          <span class="label">${many ? `${b.variants.length} colours` : 'Colour'}</span>
          <div class="variants__list" role="radiogroup" aria-label="Colour">
            ${b.variants
              .map(
                (v) => `<button type="button" class="variant" data-variant="${v.id}" role="radio" title="${esc(v.name)}">
                  <span class="variant__dot" style="background:${hex(v.swatch)}"></span>
                  <span class="variant__name">${esc(variantLabel(v))}</span>
                </button>`,
              )
              .join('')}
            ${
              b.tinted
                ? `<label class="variant variant--custom" title="Preview any colour on this base">
                    <input type="color" data-custom value="#888888" aria-label="Try any colour" />
                    <span class="variant__dot variant__dot--custom"></span>
                    <span class="variant__name">Try any colour</span>
                  </label>`
                : ''
            }
          </div>
          ${many && !b.tinted ? `<p class="muted variants__note">These materials share the same texture image.</p>` : ''}
        </div>`
      : '';
    return `
      <div class="detail__view">
        <canvas aria-label="Material preview"></canvas>
        <div class="segmented segmented--small view-pill detail__pill" role="radiogroup" aria-label="Preview view">
          <button type="button" class="segmented__btn" data-view="sphere" role="radio">3D Sphere</button>
          <button type="button" class="segmented__btn" data-view="plane" role="radio">Plane</button>
        </div>
        <p class="detail__hint" data-hint></p>
      </div>
      <div class="detail__info">
        <header class="detail__head">
          <span class="badge">${esc(b.cls)} · ${esc(b.category)}</span>
          <button type="button" class="picker__close" data-close aria-label="Close">✕</button>
        </header>
        <h2 class="detail__title" id="detail-name">${esc(b.title)}</h2>
        ${swatches}
        <div data-variant-info></div>
      </div>`;
  }

  /** The chosen colour's details: name, facts, maps, families. */
  private variantInfo(v: Variant): string {
    const row = (k: string, val: string) => (val ? `<dt>${k}</dt><dd>${val}</dd>` : '');
    const colourCell = (c: RGB | null) =>
      c ? `<span class="dot" style="background:${hex(c)}"></span>${hex(c).toUpperCase()} <span class="muted">RGB ${c.join(', ')}</span>` : '';
    const maps = v.maps
      .map(
        (x) => `
        <li class="map">
          <img class="map__thumb" src="${assetUrl(x.preview)}" alt="" loading="lazy" />
          <span class="map__info">
            <span class="map__type">${MAP_LABEL[x.type]}</span>
            <span class="map__file" title="${esc(x.file)}">${esc(x.file)}</span>
            <span class="map__meta">${x.width} × ${x.height} px · ${formatBytes(x.bytes)}${
              x.sizeMm ? ` · Revit size ${x.sizeMm[0]} × ${x.sizeMm[1]} mm` : ''
            }</span>
          </span>
          <a class="btn btn--outline map__dl" href="${downloadUrl(x.url)}" download="${esc(x.file)}" target="_blank" rel="noopener">Download</a>
        </li>`,
      )
      .join('');
    const customNote = this.custom
      ? `<p class="custom-note">Previewing custom colour <strong>${this.custom.toUpperCase()}</strong>. This isn't an HTH material yet; the texture maps below are the same.</p>`
      : '';
    return `
      ${customNote}
      <div class="copyline">
        <code>${esc(v.name)}</code>
        <button type="button" class="link-btn" data-copy="${esc(v.name)}">Copy name</button>
      </div>
      <p class="detail__desc">${esc(v.description)}</p>
      <dl class="facts">
        ${row('Category', esc(v.category))}
        ${row('Brand', esc(v.brand))}
        ${row('Colour', esc(v.colour))}
        ${row('Finish', esc(v.finish))}
        ${row('Shading colour', colourCell(v.rgb))}
        ${row('Appearance colour', colourCell(v.appearanceRgb))}
      </dl>
      <h3 class="detail__sub">Texture maps</h3>
      <ul class="maps">${maps}</ul>
      ${v.maps.some((x) => x.type === 'colour' || this.base?.tinted)
        ? `<button type="button" class="btn btn--blue detail__tm" data-texture-maker>Open in Texture Maker</button>`
        : ''}
      <details class="families">
        <summary>Used in ${v.families.length} famil${v.families.length === 1 ? 'y' : 'ies'}</summary>
        <ul>${v.families.map((f) => `<li>${esc(f)}</li>`).join('')}</ul>
      </details>
      <button type="button" class="link-btn" data-copy-link>Copy link to this material</button>`;
  }

  private showVariant(v: Variant, notify = true) {
    this.variant = v;
    const info = this.root.querySelector<HTMLElement>('[data-variant-info]')!;
    info.innerHTML = this.variantInfo(v);
    for (const b of this.root.querySelectorAll<HTMLElement>('[data-variant]')) {
      const on = !this.custom && b.dataset.variant === v.id;
      b.classList.toggle('is-on', on);
      b.setAttribute('aria-checked', String(on));
    }
    this.root.querySelector('.variant--custom')?.classList.toggle('is-on', Boolean(this.custom));
    for (const b of info.querySelectorAll<HTMLButtonElement>('[data-copy]')) {
      b.addEventListener('click', () => copy(b, b.dataset.copy!));
    }
    info.querySelector<HTMLButtonElement>('[data-copy-link]')?.addEventListener('click', (e) =>
      copy(e.currentTarget as HTMLButtonElement, location.href),
    );
    info.querySelector<HTMLButtonElement>('[data-texture-maker]')?.addEventListener('click', (e) =>
      void this.openInTextureMaker(e.currentTarget as HTMLButtonElement),
    );
    this.applyTint();
    if (notify && this.base) this.opts.onVariant(this.base, v);
  }

  private bind() {
    const r = this.root;
    r.querySelector('[data-close]')!.addEventListener('click', () => this.close());
    for (const b of r.querySelectorAll<HTMLButtonElement>('[data-view]')) {
      b.addEventListener('click', () => this.setMode(b.dataset.view as 'sphere' | 'plane'));
    }
    for (const b of r.querySelectorAll<HTMLButtonElement>('[data-variant]')) {
      b.addEventListener('click', () => {
        const v = this.base?.variants.find((x) => x.id === b.dataset.variant);
        if (!v) return;
        this.custom = null;
        this.showVariant(v);
      });
    }
    const custom = r.querySelector<HTMLInputElement>('[data-custom]');
    custom?.addEventListener('input', () => {
      this.custom = custom.value;
      r.querySelector<HTMLElement>('.variant__dot--custom')!.style.background = custom.value;
      if (this.variant) this.showVariant(this.variant, false);
    });

    // Drag to turn the sphere.
    let drag: { x: number; y: number } | null = null;
    this.canvas.addEventListener('pointerdown', (e) => {
      if (this.mode !== 'sphere') return;
      drag = { x: e.clientX, y: e.clientY };
      this.canvas.setPointerCapture(e.pointerId);
      this.canvas.classList.add('is-dragging');
    });
    this.canvas.addEventListener('pointermove', (e) => {
      if (!drag) return;
      this.view.yaw -= (e.clientX - drag.x) * 0.008;
      this.view.pitch = Math.max(-1.3, Math.min(1.3, this.view.pitch - (e.clientY - drag.y) * 0.008));
      drag = { x: e.clientX, y: e.clientY };
      this.schedule();
    });
    const end = () => {
      drag = null;
      this.canvas.classList.remove('is-dragging');
    };
    this.canvas.addEventListener('pointerup', end);
    this.canvas.addEventListener('pointercancel', end);
  }

  private setMode(mode: 'sphere' | 'plane') {
    this.mode = mode;
    for (const b of this.root.querySelectorAll<HTMLButtonElement>('[data-view]')) {
      const on = b.dataset.view === mode;
      b.classList.toggle('is-active', on);
      b.setAttribute('aria-checked', String(on));
    }
    this.canvas.classList.toggle('is-sphere', mode === 'sphere');
    this.draw();
  }

  // ---------- Preview image ----------

  /** Load the base's main map (shared by all its colours). */
  private async loadSource(b: Base) {
    const token = ++this.loadToken;
    const v = b.variants[0];
    const src = v.maps.find((x) => x.type === 'colour') ?? v.maps[0];
    this.rep = src?.sizeMm ?? DEFAULT_MM;
    const hint = this.root.querySelector<HTMLElement>('[data-hint]')!;
    hint.textContent = src?.sizeMm
      ? `Shown at Revit size: ${src.sizeMm[0]} × ${src.sizeMm[1]} mm per repeat`
      : `Revit size not recorded; shown at ${DEFAULT_MM[0]} × ${DEFAULT_MM[1]} mm`;

    const c = document.createElement('canvas');
    const ctx = c.getContext('2d', { willReadFrequently: true })!;
    try {
      if (!src) throw new Error('no map');
      const img = await loadImage(assetUrl(src.preview));
      if (token !== this.loadToken) return;
      c.width = img.naturalWidth;
      c.height = img.naturalHeight;
      ctx.drawImage(img, 0, 0);
    } catch {
      hint.textContent = 'The preview image couldn’t be loaded.';
      c.width = c.height = 4;
      ctx.fillStyle = '#b4b4b4';
      ctx.fillRect(0, 0, 4, 4);
    }
    if (token !== this.loadToken) return;
    this.source = c;
    this.lum = b.tinted ? luminance(c) : null;
    this.applyTint();
  }

  /** Colour the preview for the chosen colour (neutral bases only), then redraw. */
  private applyTint() {
    if (!this.source || !this.base) return;
    const rgb: RGB | null = this.custom
      ? hexToRgb(this.custom)
      : this.base.tinted && this.variant
        ? this.variant.tint
        : null;
    this.shown = rgb && this.lum ? tinted(this.source, this.lum, visibleTint(rgb)) : this.source;
    this.texCache = null;
    this.draw();
  }

  /** Low-res while dragging, sharp once settled. */
  private schedule() {
    cancelAnimationFrame(this.frame);
    clearTimeout(this.settle);
    this.frame = requestAnimationFrame(() => this.draw(false));
    this.settle = window.setTimeout(() => this.draw(true), 180);
  }

  private draw(sharp = true) {
    if (!this.base || this.root.hidden || !this.canvas) return;
    const dpr = window.devicePixelRatio || 1;
    const cw = this.canvas.clientWidth;
    const ch = this.canvas.clientHeight;
    if (!cw || !ch) return;
    this.canvas.width = Math.round(cw * dpr);
    this.canvas.height = Math.round(ch * dpr);
    const ctx = this.canvas.getContext('2d')!;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const bg = ctx.createRadialGradient(cw / 2, ch * 0.42, 0, cw / 2, ch * 0.42, Math.max(cw, ch) * 0.75);
    bg.addColorStop(0, '#ffffff');
    bg.addColorStop(1, '#dcdde0');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, cw, ch);
    if (!this.shown) return;
    if (this.mode === 'sphere') this.drawSphere(ctx, cw, ch, sharp ? Math.min(dpr, 2) : 1);
    else this.drawPlane(ctx, cw, ch);
  }

  private drawSphere(ctx: CanvasRenderingContext2D, cw: number, ch: number, scale: number) {
    const d = Math.round(Math.min(cw, ch) * 0.74);
    const x = (cw - d) / 2;
    const y = (ch - d) / 2 - ch * 0.02;
    const shadow = ctx.createRadialGradient(0, 0, 0, 0, 0, 1);
    shadow.addColorStop(0, 'rgba(43,42,42,0.28)');
    shadow.addColorStop(1, 'rgba(43,42,42,0)');
    ctx.save();
    ctx.translate(cw / 2, y + d * 0.99);
    ctx.scale(d * 0.46, d * 0.07);
    ctx.fillStyle = shadow;
    ctx.beginPath();
    ctx.arc(0, 0, 1, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    const size = Math.max(16, Math.round(d * scale));
    const tex = this.sphereTexture(size / 2);
    const img = new ImageData(size, size);
    renderSphere(img, { data: tex, repW: this.rep[0], repH: this.rep[1] }, this.view);
    const sc = document.createElement('canvas');
    sc.width = sc.height = size;
    sc.getContext('2d')!.putImageData(img, 0, 0);
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(sc, x, y, d, d);
  }

  /** The repeat resampled to suit the sphere's size (cached until it grows or the colour changes). */
  private sphereTexture(radius: number): ImageData {
    if (this.texCache && radius <= this.texCache.radius * 1.1) return this.texCache.data;
    const src = this.shown!;
    const ppm = sphereTexturePxPerMm(radius, this.rep[0], this.rep[1]);
    const w = Math.max(4, Math.min(2048, Math.round(this.rep[0] * ppm)));
    const h = Math.max(4, Math.min(2048, Math.round(this.rep[1] * ppm)));
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    const ctx = c.getContext('2d', { willReadFrequently: true })!;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(src, 0, 0, w, h);
    const data = ctx.getImageData(0, 0, w, h);
    this.texCache = { radius, data };
    return data;
  }

  /** Flat view: the map tiled at real size, about three repeats across, one outlined. */
  private drawPlane(ctx: CanvasRenderingContext2D, cw: number, ch: number) {
    const src = this.shown!;
    const pxPerMm = Math.min((cw * 0.34) / this.rep[0], (ch * 0.34) / this.rep[1]);
    const w = this.rep[0] * pxPerMm;
    const h = this.rep[1] * pxPerMm;
    const bx = (cw - w) / 2;
    const by = (ch - h) / 2;
    const pat = ctx.createPattern(src, 'repeat')!;
    pat.setTransform(new DOMMatrix().translate(bx, by).scale(w / src.width, h / src.height));
    ctx.fillStyle = pat;
    ctx.fillRect(0, 0, cw, ch);
    ctx.lineWidth = 2;
    ctx.strokeStyle = 'rgba(255,255,255,0.8)';
    ctx.strokeRect(bx, by, w, h);
    ctx.setLineDash([2, 5]);
    ctx.lineCap = 'round';
    ctx.strokeStyle = '#2b2a2a';
    ctx.strokeRect(bx, by, w, h);
    ctx.setLineDash([]);
  }

  /** Hand the previewed image (coloured, if tinted) to the Texture Maker at its Revit size. */
  private async openInTextureMaker(btn: HTMLButtonElement) {
    const v = this.variant;
    const shown = this.shown;
    if (!v || !shown) return;
    btn.disabled = true;
    btn.textContent = 'Opening…';
    try {
      const blob = await new Promise<Blob | null>((res) => shown.toBlob(res, 'image/jpeg', 0.9));
      if (!blob) throw new Error('encode failed');
      const label = this.custom ? `custom-${this.custom.slice(1)}` : v.colour.replace(/\s+/g, '-');
      const name = `${this.base!.title.replace(/\s+/g, '-')}_${label}.jpg`;
      await storeImageFile(blob, name);
      const s = loadState();
      saveState({
        ...s,
        material: {
          ...s.material,
          kind: 'upload',
          image: { name, widthMm: this.rep[0], mode: 'continuous' },
        },
      });
      location.href = '/texture-maker/';
    } catch {
      btn.disabled = false;
      btn.textContent = 'Couldn’t open: try again';
    }
  }
}

// ---------- Tinting ----------

/** Per-pixel brightness of an image, and its average. */
function luminance(c: HTMLCanvasElement): { data: Float32Array; mean: number } {
  const d = c.getContext('2d', { willReadFrequently: true })!.getImageData(0, 0, c.width, c.height).data;
  const out = new Float32Array(c.width * c.height);
  let sum = 0;
  for (let i = 0, p = 0; p < out.length; i += 4, p++) {
    const l = 0.2126 * d[i] + 0.7152 * d[i + 1] + 0.0722 * d[i + 2];
    out[p] = l;
    sum += l;
  }
  return { data: out, mean: Math.max(1, sum / out.length) };
}

/**
 * The base in a new colour: keeps its light and shade (weave, grain) but
 * makes its average exactly the given colour.
 */
function tinted(src: HTMLCanvasElement, lum: { data: Float32Array; mean: number }, [r, g, b]: RGB): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = src.width;
  c.height = src.height;
  const ctx = c.getContext('2d')!;
  const img = ctx.createImageData(c.width, c.height);
  const d = img.data;
  const kr = r / lum.mean;
  const kg = g / lum.mean;
  const kb = b / lum.mean;
  for (let p = 0, i = 0; p < lum.data.length; p++, i += 4) {
    const l = lum.data[p];
    d[i] = l * kr;
    d[i + 1] = l * kg;
    d[i + 2] = l * kb;
    d[i + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
  return c;
}

/**
 * Lift very dark colours a little so the weave or grain still shows (as on
 * real black fabric). Same rule as visible_tint() in the build script.
 */
function visibleTint([r, g, b]: RGB): RGB {
  const lift = Math.max(0, 40 - (0.2126 * r + 0.7152 * g + 0.0722 * b));
  return [Math.min(255, r + lift), Math.min(255, g + lift), Math.min(255, b + lift)];
}

function hexToRgb(h: string): RGB {
  const n = parseInt(h.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function loadImage(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('load failed'));
    img.src = url;
  });
}

function copy(btn: HTMLButtonElement, text: string) {
  const label = btn.textContent;
  navigator.clipboard
    ?.writeText(text)
    .then(() => {
      btn.textContent = 'Copied';
      setTimeout(() => (btn.textContent = label), 1400);
    })
    .catch(() => (btn.textContent = 'Copy failed'));
}
