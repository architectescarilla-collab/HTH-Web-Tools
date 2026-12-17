import { CATEGORIES, PATTERNS } from '../patterns';
import type { PatternDef } from '../patterns/types';
import { patternIcon } from './icons';

/**
 * "Choose Pattern" pop-over: category filter, search, and a grid of icons.
 * Closes on pick, ✕, Escape, or a click outside.
 */
export class PatternPicker {
  private root: HTMLDivElement;
  private grid: HTMLDivElement;
  private category: HTMLSelectElement;
  private search: HTMLInputElement;
  private empty: HTMLParagraphElement;

  constructor(
    private trigger: HTMLElement,
    private onPick: (p: PatternDef) => void,
  ) {
    this.root = document.createElement('div');
    this.root.className = 'picker';
    this.root.hidden = true;
    this.root.setAttribute('role', 'dialog');
    this.root.setAttribute('aria-label', 'Choose pattern');
    this.root.innerHTML = `
      <header class="picker__head">
        <h2 class="picker__title">Choose Pattern</h2>
        <select class="input picker__category" aria-label="Category"></select>
        <input class="input picker__search" type="search" placeholder="Search" aria-label="Search patterns" />
        <button type="button" class="picker__close" aria-label="Close">✕</button>
      </header>
      <div class="picker__grid"></div>
      <p class="picker__empty" hidden>No patterns match.</p>`;
    document.body.append(this.root);

    this.grid = this.root.querySelector('.picker__grid')!;
    this.category = this.root.querySelector('.picker__category')!;
    this.search = this.root.querySelector('.picker__search')!;
    this.empty = this.root.querySelector('.picker__empty')!;

    // Only list categories that have patterns yet.
    this.category.append(new Option('All categories', ''));
    for (const cat of CATEGORIES) {
      const n = PATTERNS.filter((p) => p.category === cat).length;
      if (n) this.category.append(new Option(`${cat} (${n})`, cat));
    }

    for (const p of PATTERNS) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'picker__item';
      btn.dataset.id = p.id;
      btn.dataset.category = p.category;
      btn.dataset.name = p.name.toLowerCase();
      btn.innerHTML = `<img alt="" width="56" height="56" /><span>${p.name}</span>`;
      if (p.plain) btn.title = 'No pattern: the material fills the whole texture';
      btn.addEventListener('click', () => {
        this.onPick(p);
        this.close();
      });
      this.grid.append(btn);
    }

    this.category.addEventListener('change', () => this.filter());
    this.search.addEventListener('input', () => this.filter());
    this.root.querySelector('.picker__close')!.addEventListener('click', () => this.close());
    trigger.addEventListener('click', () => (this.root.hidden ? this.open() : this.close()));

    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && !this.root.hidden) this.close();
    });
    document.addEventListener('pointerdown', (e) => {
      const t = e.target as Node;
      if (!this.root.hidden && !this.root.contains(t) && !this.trigger.contains(t)) this.close();
    });
  }

  setCurrent(id: string) {
    for (const el of this.grid.children) {
      const b = el as HTMLButtonElement;
      b.classList.toggle('is-active', b.dataset.id === id);
      b.setAttribute('aria-pressed', String(b.dataset.id === id));
    }
  }

  open() {
    // Draw icons the first time the picker opens, not at page load.
    for (const el of this.grid.querySelectorAll<HTMLButtonElement>('.picker__item')) {
      const img = el.querySelector('img')!;
      if (!img.src) img.src = patternIcon(PATTERNS.find((p) => p.id === el.dataset.id)!);
    }
    this.root.hidden = false;
    this.trigger.setAttribute('aria-expanded', 'true');
    this.grid.querySelector<HTMLElement>('.is-active')?.scrollIntoView({ block: 'nearest' });
    this.search.focus();
  }

  close() {
    this.root.hidden = true;
    this.trigger.setAttribute('aria-expanded', 'false');
  }

  private filter() {
    const cat = this.category.value;
    const q = this.search.value.trim().toLowerCase();
    let shown = 0;
    for (const el of this.grid.children) {
      const b = el as HTMLButtonElement;
      const ok = (!cat || b.dataset.category === cat) && (!q || b.dataset.name!.includes(q));
      b.hidden = !ok;
      if (ok) shown++;
    }
    this.empty.hidden = shown > 0;
  }
}
