import { getMaterialImage, type MaterialImage } from '../material-image';
import type { TextureState } from '../state';
import { renderSphere, sphereTexturePxPerMm, type SphereView } from './sphere';
import { layout, renderTexture } from './texture';

export type ViewMode = 'sphere' | 'plane';

/**
 * The preview area beside the panel, in one of two views:
 * - plane: the texture tiled flat, with a dotted box marking one repeat (what Save exports);
 * - sphere: the texture wrapped round a lit 3D ball at real size; drag to turn it.
 */
export class Preview {
  private ctx: CanvasRenderingContext2D;
  private tex = document.createElement('canvas');
  private state: TextureState | null = null;
  private mode: ViewMode = 'sphere';
  private frame = 0;
  private settleTimer = 0;

  // Sphere view.
  private view: SphereView = { yaw: -0.5, pitch: -0.32 };
  private sphereCanvas = document.createElement('canvas');
  private sphereTex: {
    key: TextureState;
    img: MaterialImage | null;
    radius: number;
    data: ImageData;
    repW: number;
    repH: number;
  } | null = null;
  private drag: { x: number; y: number; id: number } | null = null;

  constructor(private canvas: HTMLCanvasElement) {
    this.ctx = canvas.getContext('2d')!;
    new ResizeObserver(() => this.schedule()).observe(canvas);
    this.bindDrag();
  }

  update(state: TextureState) {
    this.state = state;
    this.schedule();
  }

  setMode(mode: ViewMode) {
    this.mode = mode;
    this.canvas.classList.toggle('is-sphere', mode === 'sphere');
    this.schedule();
  }

  /**
   * Draw on the next frame. The sphere is costly per pixel, so while things
   * are changing it draws at 1× and sharpens once they settle.
   */
  private schedule() {
    cancelAnimationFrame(this.frame);
    clearTimeout(this.settleTimer);
    const sharp = this.mode === 'plane';
    this.frame = requestAnimationFrame(() => this.draw(sharp));
    if (!sharp) this.settleTimer = window.setTimeout(() => this.draw(true), 180);
  }

  private draw(sharp: boolean) {
    const s = this.state;
    if (!s) return;
    const dpr = window.devicePixelRatio || 1;
    const cw = this.canvas.clientWidth;
    const ch = this.canvas.clientHeight;
    if (cw === 0 || ch === 0) return;
    this.canvas.width = Math.round(cw * dpr);
    this.canvas.height = Math.round(ch * dpr);
    const ctx = this.ctx;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, cw, ch);
    if (this.mode === 'sphere') this.drawSphere(s, cw, ch, sharp ? Math.min(dpr, 2) : 1);
    else this.drawPlane(s, cw, ch, dpr);
  }

  private drawPlane(s: TextureState, cw: number, ch: number, dpr: number) {
    // Fit the repeat into ~60% of the area.
    const rep = layout(s);
    const pxPerMm = Math.min((cw * 0.6) / rep.width, (ch * 0.6) / rep.height);
    const boxW = rep.width * pxPerMm;
    const boxH = rep.height * pxPerMm;
    renderTexture(s, boxW * dpr, this.tex);
    const boxX = (cw - boxW) / 2;
    const boxY = (ch - boxH) / 2;

    const ctx = this.ctx;
    // Tile the texture so a repeat starts exactly at the box corner.
    const pat = ctx.createPattern(this.tex, 'repeat')!;
    pat.setTransform(
      new DOMMatrix().translate(boxX, boxY).scale(boxW / this.tex.width, boxH / this.tex.height),
    );
    ctx.fillStyle = pat;
    ctx.fillRect(0, 0, cw, ch);

    // Repeat outline: white under black dots so it reads on any colour.
    ctx.lineWidth = 2;
    ctx.setLineDash([]);
    ctx.strokeStyle = 'rgba(255,255,255,0.8)';
    ctx.strokeRect(boxX, boxY, boxW, boxH);
    ctx.setLineDash([2, 5]);
    ctx.lineCap = 'round';
    ctx.strokeStyle = '#2b2a2a';
    ctx.strokeRect(boxX, boxY, boxW, boxH);
  }

  private drawSphere(s: TextureState, cw: number, ch: number, scale: number) {
    const ctx = this.ctx;
    const d = Math.round(Math.min(cw, ch) * 0.72); // CSS px
    const x = (cw - d) / 2;
    const y = (ch - d) / 2 - ch * 0.02;

    // Studio backdrop and a soft contact shadow.
    const bg = ctx.createRadialGradient(cw / 2, ch * 0.42, 0, cw / 2, ch * 0.42, Math.max(cw, ch) * 0.75);
    bg.addColorStop(0, '#ffffff');
    bg.addColorStop(1, '#dcdde0');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, cw, ch);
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

    // The sphere itself, rendered per pixel at `scale` and laid on top.
    const size = Math.max(16, Math.round(d * scale));
    const tex = this.sphereTexture(s, size / 2);
    if (this.sphereCanvas.width !== size) this.sphereCanvas.width = this.sphereCanvas.height = size;
    const sctx = this.sphereCanvas.getContext('2d')!;
    const img = sctx.createImageData(size, size);
    renderSphere(img, tex, this.view);
    sctx.putImageData(img, 0, 0);
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(this.sphereCanvas, x, y, d, d);

    // Hint.
    ctx.font = '600 11px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillStyle = '#949494';
    ctx.fillText('DRAG TO ROTATE', cw / 2, Math.min(ch - 16, y + d + d * 0.12 + 14));
  }

  /** The texture's pixels at a resolution that suits the sphere's size (cached). */
  private sphereTexture(s: TextureState, radius: number) {
    const c = this.sphereTex;
    const img = getMaterialImage();
    // Reuse while the settings and image are the same and the sphere hasn't grown much.
    if (c && c.key === s && c.img === img && radius <= c.radius * 1.1) return c;
    const rep = layout(s);
    const pxPerMm = sphereTexturePxPerMm(radius, rep.width, rep.height);
    const canvas = renderTexture(s, Math.max(32, Math.min(4096, rep.width * pxPerMm)));
    const data = canvas.getContext('2d')!.getImageData(0, 0, canvas.width, canvas.height);
    this.sphereTex = { key: s, img, radius, data, repW: rep.width, repH: rep.height };
    return this.sphereTex;
  }

  private bindDrag() {
    const el = this.canvas;
    el.addEventListener('pointerdown', (e) => {
      if (this.mode !== 'sphere') return;
      this.drag = { x: e.clientX, y: e.clientY, id: e.pointerId };
      el.setPointerCapture(e.pointerId);
      el.classList.add('is-dragging');
    });
    el.addEventListener('pointermove', (e) => {
      if (!this.drag || e.pointerId !== this.drag.id) return;
      const k = 0.008;
      this.view.yaw -= (e.clientX - this.drag.x) * k;
      this.view.pitch = Math.max(-1.3, Math.min(1.3, this.view.pitch - (e.clientY - this.drag.y) * k));
      this.drag.x = e.clientX;
      this.drag.y = e.clientY;
      this.schedule();
    });
    const end = (e: PointerEvent) => {
      if (!this.drag || e.pointerId !== this.drag.id) return;
      this.drag = null;
      el.classList.remove('is-dragging');
    };
    el.addEventListener('pointerup', end);
    el.addEventListener('pointercancel', end);
  }
}
