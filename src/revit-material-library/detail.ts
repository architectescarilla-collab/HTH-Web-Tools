import { storeImageFile } from '../texture-maker/material-image';
import { renderSphere, sphereTexturePxPerMm, type SphereView } from '../texture-maker/render/sphere';
import { loadState, saveState } from '../texture-maker/state';
import { assetUrl, downloadUrl, formatBytes, hex, type Material, type MaterialMap } from './data';

const MAP_LABEL: Record<MaterialMap['type'], string> = { colour: 'Colour', bump: 'Bump', cutout: 'Cutout' };
const DEFAULT_MM: [number, number] = [600, 600];
const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);

/**
 * The material view: a large 3D sphere (drag to turn) or flat tiled preview
 * on the left; name, Revit details, maps and downloads on the right.
 */
export class MaterialDetail {
  private m: Material | null = null;
  private mode: 'sphere' | 'plane' = 'sphere';
  private view: SphereView = { yaw: -0.5, pitch: -0.32 };
  private source: HTMLCanvasElement | null = null; // one repeat, full preview resolution
  private rep: [number, number] = DEFAULT_MM;
  private texCache: { radius: number; data: ImageData } | null = null;
  private canvas!: HTMLCanvasElement;
  private frame = 0;
  private settle = 0;
  private loadToken = 0;

  constructor(
    private root: HTMLElement,
    private opts: { onClose: () => void },
  ) {
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && !this.root.hidden) this.close();
    });
    new ResizeObserver(() => this.draw()).observe(root);
  }

  open(m: Material) {
    this.m = m;
    this.source = null;
    this.texCache = null;
    this.root.innerHTML = this.template(m);
    this.root.hidden = false;
    this.canvas = this.root.querySelector('canvas')!;
    this.bind();
    this.setMode(this.mode);
    void this.loadSource(m);
    this.root.querySelector<HTMLElement>('[data-close]')!.focus();
  }

  close() {
    this.root.hidden = true;
    this.root.innerHTML = '';
    this.m = null;
    this.opts.onClose();
  }

  private template(m: Material): string {
    const title = m.colour && m.colour !== 'TBC' ? m.colour : m.name.replace(/^HTH - /, '');
    const row = (k: string, v: string) => (v ? `<dt>${k}</dt><dd>${v}</dd>` : '');
    const colourCell = (c: [number, number, number] | null) =>
      c ? `<span class="dot" style="background:${hex(c)}"></span>${hex(c).toUpperCase()} <span class="muted">RGB ${c.join(', ')}</span>` : '';
    const maps = m.maps.length
      ? m.maps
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
          .join('')
      : `<li class="muted">No texture maps: this material is a plain colour in Revit.</li>`;
    const colourMap = m.maps.find((x) => x.type === 'colour');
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
          <span class="badge">${esc(m.cls)} · ${esc(m.category)}</span>
          <button type="button" class="picker__close" data-close aria-label="Close">✕</button>
        </header>
        <h2 class="detail__title" id="detail-name">${esc(title)}</h2>
        <div class="copyline">
          <code>${esc(m.name)}</code>
          <button type="button" class="link-btn" data-copy="${esc(m.name)}">Copy name</button>
        </div>
        <p class="detail__desc">${esc(m.description)}</p>
        <dl class="facts">
          ${row('Category', esc(m.category))}
          ${row('Brand', esc(m.brand))}
          ${row('Colour', esc(m.colour))}
          ${row('Finish', esc(m.finish))}
          ${row('Shading colour', colourCell(m.rgb))}
          ${row('Appearance colour', colourCell(m.appearanceRgb))}
        </dl>
        <h3 class="detail__sub">Texture maps</h3>
        <ul class="maps">${maps}</ul>
        ${
          colourMap
            ? `<button type="button" class="btn btn--blue detail__tm" data-texture-maker>Open in Texture Maker</button>`
            : ''
        }
        <details class="families">
          <summary>Used in ${m.families.length} famil${m.families.length === 1 ? 'y' : 'ies'}</summary>
          <ul>${m.families.map((f) => `<li>${esc(f)}</li>`).join('')}</ul>
        </details>
        <button type="button" class="link-btn" data-copy-link>Copy link to this material</button>
      </div>`;
  }

  private bind() {
    const r = this.root;
    r.querySelector('[data-close]')!.addEventListener('click', () => this.close());
    for (const b of r.querySelectorAll<HTMLButtonElement>('[data-view]')) {
      b.addEventListener('click', () => this.setMode(b.dataset.view as 'sphere' | 'plane'));
    }
    for (const b of r.querySelectorAll<HTMLButtonElement>('[data-copy]')) {
      b.addEventListener('click', () => copy(b, b.dataset.copy!));
    }
    r.querySelector<HTMLButtonElement>('[data-copy-link]')?.addEventListener('click', (e) =>
      copy(e.currentTarget as HTMLButtonElement, location.href),
    );
    r.querySelector<HTMLButtonElement>('[data-texture-maker]')?.addEventListener('click', (e) =>
      void this.openInTextureMaker(e.currentTarget as HTMLButtonElement),
    );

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

  /** Load what the preview shows: the colour map, else the bump map tinted, else the plain colour. */
  private async loadSource(m: Material) {
    const token = ++this.loadToken;
    const colour = m.maps.find((x) => x.type === 'colour');
    const bump = m.maps.find((x) => x.type === 'bump');
    const src = colour ?? bump;
    this.rep = src?.sizeMm ?? DEFAULT_MM;
    const hint = this.root.querySelector<HTMLElement>('[data-hint]')!;
    hint.textContent = src
      ? src.sizeMm
        ? `Shown at Revit size: ${src.sizeMm[0]} × ${src.sizeMm[1]} mm per repeat`
        : `Revit size not recorded; shown at ${DEFAULT_MM[0]} × ${DEFAULT_MM[1]} mm`
      : 'Plain colour';

    const c = document.createElement('canvas');
    const ctx = c.getContext('2d', { willReadFrequently: true })!;
    if (!src) {
      c.width = c.height = 4;
      ctx.fillStyle = hex(m.appearanceRgb ?? m.rgb);
      ctx.fillRect(0, 0, 4, 4);
    } else {
      try {
        const img = await loadImage(assetUrl(src.preview));
        if (token !== this.loadToken) return;
        c.width = img.naturalWidth;
        c.height = img.naturalHeight;
        ctx.drawImage(img, 0, 0);
        if (src === bump) {
          // Bump only: show its relief in the material's colour.
          ctx.globalCompositeOperation = 'multiply';
          ctx.fillStyle = hex(m.appearanceRgb ?? m.rgb);
          ctx.fillRect(0, 0, c.width, c.height);
        }
      } catch {
        hint.textContent = 'The preview image couldn’t be loaded.';
        c.width = c.height = 4;
        ctx.fillStyle = hex(m.swatch);
        ctx.fillRect(0, 0, 4, 4);
      }
    }
    if (token !== this.loadToken) return;
    this.source = c;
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
    if (!this.m || this.root.hidden || !this.canvas) return;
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
    if (!this.source) return;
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

  /** The repeat resampled to suit the sphere's size (cached until it grows). */
  private sphereTexture(radius: number): ImageData {
    if (this.texCache && radius <= this.texCache.radius * 1.1) return this.texCache.data;
    const src = this.source!;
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
    const src = this.source!;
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

  /** Hand the colour map to the Texture Maker as an uploaded material, at its Revit size. */
  private async openInTextureMaker(btn: HTMLButtonElement) {
    const m = this.m;
    const map = m?.maps.find((x) => x.type === 'colour');
    if (!m || !map) return;
    btn.disabled = true;
    btn.textContent = 'Opening…';
    try {
      const blob = await (await fetch(assetUrl(map.preview))).blob();
      const name = map.file.replace(/\.[^.]+$/, '.jpg');
      await storeImageFile(blob, name);
      const s = loadState();
      saveState({
        ...s,
        material: {
          ...s.material,
          kind: 'upload',
          image: { name, widthMm: map.sizeMm?.[0] ?? DEFAULT_MM[0], mode: 'continuous' },
        },
      });
      location.href = '/texture-maker/';
    } catch {
      btn.disabled = false;
      btn.textContent = 'Couldn’t open: try again';
    }
  }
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
