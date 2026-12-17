import { LIMITS, NO_ADJUSTMENTS, type Adjustments, type TextureState } from '../state';

interface Api {
  get(): TextureState;
  set(next: TextureState): void;
}

type SliderKey = 'brightness' | 'contrast' | 'hue' | 'saturation';

const SLIDERS: { key: SliderKey; label: string; min: number; max: number; unit: string }[] = [
  { key: 'brightness', label: 'Brightness', ...LIMITS.percent, unit: '' },
  { key: 'contrast', label: 'Contrast', ...LIMITS.percent, unit: '' },
  { key: 'hue', label: 'Hue', ...LIMITS.hue, unit: '°' },
  { key: 'saturation', label: 'Saturation', ...LIMITS.percent, unit: '' },
];

const signed = (v: number, unit = '') => (v > 0 ? `+${v}${unit}` : v < 0 ? `−${-v}${unit}` : `0${unit}`);

/** One-line description of the adjustments for the panel button. */
export function adjustSummary(a: Adjustments): string {
  const parts = SLIDERS.filter((s) => a[s.key]).map((s) => `${s.label} ${signed(a[s.key], s.unit)}`);
  if (a.invert) parts.push('Inverted');
  return parts.length ? parts.join(', ') : 'None';
}

/**
 * The Adjustments pop-over: brightness, contrast, hue, saturation and invert,
 * applied live to the tile faces. Each slider resets on its Reset link or a double-click.
 */
export class AdjustmentsPopover {
  private root: HTMLDivElement;
  private inputs = new Map<SliderKey, { range: HTMLInputElement; out: HTMLOutputElement }>();
  private invert: HTMLInputElement;

  constructor(
    private trigger: HTMLButtonElement,
    private api: Api,
  ) {
    this.root = document.createElement('div');
    this.root.className = 'popover';
    this.root.hidden = true;
    this.root.setAttribute('role', 'dialog');
    this.root.setAttribute('aria-label', 'Adjustments');
    this.root.innerHTML = `
      <header class="popover__head">
        <h2 class="popover__title">Adjustments</h2>
        <button type="button" class="link-btn" data-reset-all>Reset all</button>
        <button type="button" class="picker__close" aria-label="Close">✕</button>
      </header>
      <div class="popover__body">
        ${SLIDERS.map(
          (s) => `
          <div class="slider">
            <div class="slider__head">
              <label class="label" for="adj-${s.key}">${s.label}</label>
              <output class="slider__value" for="adj-${s.key}"></output>
              <button type="button" class="link-btn" data-reset="${s.key}">Reset</button>
            </div>
            <input id="adj-${s.key}" class="slider__range" type="range" min="${s.min}" max="${s.max}" step="1" />
          </div>`,
        ).join('')}
        <label class="check">
          <input type="checkbox" id="adj-invert" />
          <span>Invert colours</span>
        </label>
        <p class="popover__note">Applies to the tiles only. Joints keep their colour.</p>
      </div>`;
    document.body.append(this.root);

    for (const s of SLIDERS) {
      const range = this.root.querySelector<HTMLInputElement>(`#adj-${s.key}`)!;
      const out = this.root.querySelector<HTMLOutputElement>(`output[for="adj-${s.key}"]`)!;
      this.inputs.set(s.key, { range, out });
      range.addEventListener('input', () => this.change({ [s.key]: Number(range.value) }));
      range.addEventListener('dblclick', () => this.change({ [s.key]: 0 }));
    }
    this.invert = this.root.querySelector('#adj-invert')!;
    this.invert.addEventListener('change', () => this.change({ invert: this.invert.checked }));

    this.root.addEventListener('click', (e) => {
      const t = e.target as HTMLElement;
      const key = t.dataset.reset as SliderKey | undefined;
      if (key) this.change({ [key]: 0 });
      if (t.hasAttribute('data-reset-all')) this.change({ ...NO_ADJUSTMENTS });
    });
    this.root.querySelector('.picker__close')!.addEventListener('click', () => this.close());
    trigger.addEventListener('click', () => (this.root.hidden ? this.open() : this.close()));
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && !this.root.hidden) this.close();
    });
    document.addEventListener('pointerdown', (e) => {
      const t = e.target as Node;
      if (!this.root.hidden && !this.root.contains(t) && !this.trigger.contains(t)) this.close();
    });
    window.addEventListener('resize', () => this.place());
  }

  private change(patch: Partial<Adjustments>) {
    const s = this.api.get();
    this.api.set({ ...s, adjust: { ...s.adjust, ...patch } });
  }

  /** Reflect the state in the sliders. */
  sync() {
    const a = this.api.get().adjust;
    for (const s of SLIDERS) {
      const { range, out } = this.inputs.get(s.key)!;
      if (document.activeElement !== range || Number(range.value) !== a[s.key]) range.value = String(a[s.key]);
      out.textContent = signed(a[s.key], s.unit);
      out.classList.toggle('is-changed', a[s.key] !== 0);
    }
    this.invert.checked = a.invert;
  }

  open() {
    this.sync();
    this.root.hidden = false;
    this.trigger.setAttribute('aria-expanded', 'true');
    this.place();
  }

  close() {
    this.root.hidden = true;
    this.trigger.setAttribute('aria-expanded', 'false');
  }

  /** Sit beside the panel, level with the button, kept on screen. */
  private place() {
    if (this.root.hidden || window.innerWidth <= 640) return;
    const b = this.trigger.getBoundingClientRect();
    const h = this.root.offsetHeight;
    this.root.style.top = `${Math.max(20, Math.min(b.top - 40, window.innerHeight - h - 20))}px`;
  }
}
