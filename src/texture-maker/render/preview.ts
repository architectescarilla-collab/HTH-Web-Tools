import type { TextureState } from '../state';
import { layout, renderTexture } from './texture';

/**
 * The full-window preview: the texture tiled across the whole stage, with a
 * dotted box marking one repeat (what Save will export).
 */
export class Preview {
  private ctx: CanvasRenderingContext2D;
  private tex = document.createElement('canvas');
  private state: TextureState | null = null;
  private frame = 0;

  constructor(
    private canvas: HTMLCanvasElement,
    /** Area of the stage not covered by the panel, so the box centres in the free space. */
    private freeArea: () => { left: number; top: number; right: number; bottom: number },
  ) {
    this.ctx = canvas.getContext('2d')!;
    new ResizeObserver(() => this.schedule()).observe(canvas);
  }

  update(state: TextureState) {
    this.state = state;
    this.schedule();
  }

  private schedule() {
    cancelAnimationFrame(this.frame);
    this.frame = requestAnimationFrame(() => this.draw());
  }

  private draw() {
    const s = this.state;
    if (!s) return;
    const dpr = window.devicePixelRatio || 1;
    const cw = this.canvas.clientWidth;
    const ch = this.canvas.clientHeight;
    this.canvas.width = Math.round(cw * dpr);
    this.canvas.height = Math.round(ch * dpr);

    // Fit the repeat into ~60% of the free area.
    const rep = layout(s);
    const free = this.freeArea();
    const fw = Math.max(100, free.right - free.left);
    const fh = Math.max(100, free.bottom - free.top);
    const pxPerMm = Math.min((fw * 0.6) / rep.width, (fh * 0.6) / rep.height);
    const boxW = rep.width * pxPerMm;
    const boxH = rep.height * pxPerMm;

    renderTexture(s, boxW * dpr, this.tex);

    const boxX = free.left + (fw - boxW) / 2;
    const boxY = free.top + (fh - boxH) / 2;

    const ctx = this.ctx;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, cw, ch);

    // Tile the texture so a repeat starts exactly at the box corner.
    const pat = ctx.createPattern(this.tex, 'repeat')!;
    pat.setTransform(
      new DOMMatrix()
        .translate(boxX, boxY)
        .scale(boxW / this.tex.width, boxH / this.tex.height),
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
}
