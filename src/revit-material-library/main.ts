import { COLOUR_GROUPS, assetUrl, hex, loadLibrary, variantLabel, type Base, type Variant } from './data';
import { MaterialDetail } from './detail';
import {
  EMPTY_FILTERS,
  applyFilters,
  filtersFromQuery,
  filtersToQuery,
  matchingVariants,
  type Filters,
} from './filters';

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const el = {
  search: $<HTMLInputElement>('search'),
  tags: $('tag-chips'),
  categories: $('category-chips'),
  colours: $('colour-swatches'),
  brand: $<HTMLSelectElement>('brand'),
  finish: $<HTMLSelectElement>('finish'),
  sort: $<HTMLSelectElement>('sort'),
  thumb: $<HTMLInputElement>('thumb-size'),
  reset: $<HTMLButtonElement>('reset'),
  count: $('count'),
  active: $('active-filters'),
  grid: $('grid'),
  empty: $('empty'),
  results: $('results'),
};

let all: Base[] = [];
let variantCount = 0;
let filters: Filters = filtersFromQuery(location.search);
const cards = new Map<string, HTMLButtonElement>();
const detail = new MaterialDetail($('detail'), {
  onClose: () => setOpen(null),
  onVariant: (b, v) => setOpen(b, v),
});
const allVariants = () => all.flatMap((b) => b.variants);

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);

// ---------- Thumbnail size (a viewing preference, kept in this browser) ----------
const THUMB_KEY = 'hth-material-library:thumb';
el.thumb.value = localStorage.getItem(THUMB_KEY) ?? '160';
const applyThumb = () => document.documentElement.style.setProperty('--thumb', `${el.thumb.value}px`);
applyThumb();
el.thumb.addEventListener('input', () => {
  applyThumb();
  localStorage.setItem(THUMB_KEY, el.thumb.value);
});

// ---------- Start ----------
loadLibrary()
  .then((lib) => {
    all = lib.bases;
    variantCount = lib.variantCount;
    buildCards();
    buildStaticOptions();
    render();
    const p = new URLSearchParams(location.search);
    const open = p.get('m');
    if (open) openFromLink(open, p.get('v'));
  })
  .catch((e: Error) => {
    el.count.textContent = e.message;
  });

const MAX_DOTS = 8;

function buildCards() {
  const frag = document.createDocumentFragment();
  for (const b of all) {
    const v0 = b.variants.find((v) => v.id === b.cover) ?? b.variants[0];
    const many = b.variants.length > 1;
    const card = document.createElement('button');
    card.type = 'button';
    card.className = 'card';
    card.setAttribute('role', 'listitem');
    card.dataset.id = b.id;
    card.title = many ? `${b.title}: ${b.variants.length} colours` : v0.name;
    const meta = [b.category, b.brand !== 'Generic' && b.brand !== 'Various' ? b.brand : ''];
    if (!many && v0.finish && v0.finish !== 'TBC') meta.push(v0.finish);
    const dots = many
      ? `<span class="card__dots">${b.variants
          .slice(0, MAX_DOTS)
          .map((v) => `<span class="dot" data-v="${v.id}" style="background:${hex(v.swatch)}" title="${esc(variantLabel(v))}"></span>`)
          .join('')}${b.variants.length > MAX_DOTS ? `<span class="card__more">+${b.variants.length - MAX_DOTS}</span>` : ''}</span>`
      : '';
    card.innerHTML = `
      <span class="card__thumb" style="--swatch: rgb(${v0.swatch.join(',')})">
        <img loading="lazy" decoding="async" alt="" src="${assetUrl(b.thumb)}" />
      </span>
      <span class="card__name">${esc(b.title)}</span>
      <span class="card__meta">${esc(meta.filter(Boolean).join(' · '))}</span>
      ${dots}
      ${many ? `<span class="card__badge">${b.variants.length} colours</span>` : ''}`;
    // A missing thumbnail falls back to the swatch colour behind it.
    card.querySelector('img')!.addEventListener('error', (e) => ((e.target as HTMLImageElement).style.visibility = 'hidden'));
    card.addEventListener('click', () => openBase(b));
    cards.set(b.id, card);
    frag.append(card);
  }
  el.grid.append(frag);
}

/** Options whose lists don't change with filtering (counts are refreshed in render). */
function buildStaticOptions() {
  // Suggested search words: the most common tags that aren't codes.
  const counts = new Map<string, number>();
  const skip = new Set(['HTH', 'TBC', 'Generic', ...allVariants().map((v) => v.cls)]);
  for (const v of allVariants()) for (const t of v.tags) if (!skip.has(t) && t.length > 2) counts.set(t, (counts.get(t) ?? 0) + 1);
  const top = [...counts.entries()].sort((a, b) => b[1] - a[1]).slice(0, 14).map(([t]) => t);
  el.tags.innerHTML = top.map((t) => `<button type="button" class="chip chip--ghost" data-tag="${esc(t)}">${esc(t)}</button>`).join('');
  el.tags.addEventListener('click', (e) => {
    const t = (e.target as HTMLElement).dataset.tag;
    if (!t) return;
    const words = filters.q.split(/\s+/).filter(Boolean);
    if (!words.some((w) => w.toLowerCase() === t.toLowerCase())) words.push(t);
    set({ q: words.join(' ') });
  });
}

function set(patch: Partial<Filters>) {
  filters = { ...filters, ...patch };
  render();
  syncUrl();
}

function syncUrl() {
  const p = new URLSearchParams(filtersToQuery(filters));
  const cur = new URLSearchParams(location.search);
  for (const k of ['m', 'v']) if (cur.get(k)) p.set(k, cur.get(k)!);
  const qs = p.toString();
  history.replaceState(history.state, '', qs ? `?${qs}` : location.pathname);
}

// ---------- Render sidebar counts + grid ----------
function render() {
  // Search box (don't fight the user while typing).
  if (document.activeElement !== el.search) el.search.value = filters.q;

  // Categories: CLS codes with counts given the other filters.
  const catCounts = countBy((v) => v.cls, 'categories');
  const catLabel = new Map(allVariants().map((v) => [v.cls, v.category]));
  const cats = [...catLabel.keys()].sort((a, b) => catLabel.get(a)!.localeCompare(catLabel.get(b)!));
  el.categories.innerHTML = cats
    .map((c) => {
      const on = filters.categories.includes(c);
      const n = catCounts.get(c) ?? 0;
      return `<button type="button" class="chip${on ? ' is-on' : ''}" data-cat="${c}" aria-pressed="${on}" ${!n && !on ? 'disabled' : ''}>
        ${esc(catLabel.get(c)!)} <span class="chip__n">${n}</span></button>`;
    })
    .join('');

  // Colours.
  const colCounts = countBy((v) => v.colourGroup, 'colours');
  el.colours.innerHTML = COLOUR_GROUPS.map(([name, css]) => {
    const on = filters.colours.includes(name);
    const n = colCounts.get(name) ?? 0;
    return `<button type="button" class="swatch${on ? ' is-on' : ''}" data-colour="${name}" style="--c:${css}"
      title="${name} (${n})" aria-label="${name}, ${n} materials" aria-pressed="${on}" ${!n && !on ? 'disabled' : ''}></button>`;
  }).join('');

  // Brand / finish selects.
  fillSelect(el.brand, 'brand', 'All brands', (v) => v.brand);
  fillSelect(el.finish, 'finish', 'All finishes', (v) => v.finish);

  el.sort.value = filters.sort;

  // Grid: show/hide existing cards and put them in order.
  const list = applyFilters(all, filters);
  const shown = new Set(list.map((b) => b.id));
  for (const [id, card] of cards) card.hidden = !shown.has(id);
  const frag = document.createDocumentFragment();
  const filtering = filtersToQuery({ ...filters, sort: 'name' }) !== '';
  for (const b of list) {
    const card = cards.get(b.id)!;
    // Dim the colour dots that don't match the filters.
    if (b.variants.length > 1) {
      const ok = new Set(matchingVariants(b, filters).map((v) => v.id));
      for (const d of card.querySelectorAll<HTMLElement>('.dot')) d.classList.toggle('is-dim', filtering && !ok.has(d.dataset.v!));
    }
    frag.append(card);
  }
  el.grid.append(frag);

  const colours = list.reduce((n, b) => n + matchingVariants(b, filters).length, 0);
  el.count.textContent = filtering
    ? `${list.length} of ${all.length} materials · ${colours} colours`
    : `${all.length} materials · ${variantCount} colours`;
  el.empty.hidden = list.length > 0;
  renderActive();
}

/** For each value of `key`, how many bases have a matching colour with that value. */
function countBy(key: (v: Variant) => string, skip: keyof Filters) {
  const out = new Map<string, number>();
  for (const b of all) {
    for (const k of new Set(matchingVariants(b, filters, skip).map(key))) out.set(k, (out.get(k) ?? 0) + 1);
  }
  return out;
}

function fillSelect(sel: HTMLSelectElement, k: 'brand' | 'finish', allLabel: string, key: (v: Variant) => string) {
  const counts = countBy(key, k);
  const values = [...new Set(allVariants().map(key))].filter(Boolean).sort((a, b) => a.localeCompare(b));
  sel.innerHTML =
    `<option value="">${allLabel}</option>` +
    values
      .filter((v) => counts.get(v) || v === filters[k])
      .map((v) => `<option value="${esc(v)}">${esc(v)} (${counts.get(v) ?? 0})</option>`)
      .join('');
  sel.value = filters[k];
}

/** Removable chips for everything that's filtering, above the grid. */
function renderActive() {
  const chips: string[] = [];
  const add = (label: string, act: string) =>
    chips.push(`<button type="button" class="chip is-on" data-remove="${esc(act)}">${esc(label)} <span aria-hidden="true">✕</span></button>`);
  if (filters.q) add(`“${filters.q}”`, 'q');
  const catLabel = new Map(allVariants().map((v) => [v.cls, v.category]));
  for (const c of filters.categories) add(catLabel.get(c) ?? c, `cat:${c}`);
  for (const c of filters.colours) add(c, `colour:${c}`);
  if (filters.brand) add(filters.brand, 'brand');
  if (filters.finish) add(filters.finish, 'finish');
  el.active.innerHTML = chips.join('');
}

// ---------- Events ----------
let searchTimer = 0;
el.search.addEventListener('input', () => {
  clearTimeout(searchTimer);
  searchTimer = window.setTimeout(() => set({ q: el.search.value.trim() }), 120);
});
el.categories.addEventListener('click', (e) => {
  const c = (e.target as HTMLElement).closest<HTMLElement>('[data-cat]')?.dataset.cat;
  if (c) set({ categories: toggle(filters.categories, c) });
});
el.colours.addEventListener('click', (e) => {
  const c = (e.target as HTMLElement).closest<HTMLElement>('[data-colour]')?.dataset.colour;
  if (c) set({ colours: toggle(filters.colours, c) });
});
el.brand.addEventListener('change', () => set({ brand: el.brand.value }));
el.finish.addEventListener('change', () => set({ finish: el.finish.value }));
el.sort.addEventListener('change', () => set({ sort: el.sort.value as Filters['sort'] }));
el.reset.addEventListener('click', () => set({ ...EMPTY_FILTERS, sort: filters.sort }));
el.active.addEventListener('click', (e) => {
  const r = (e.target as HTMLElement).closest<HTMLElement>('[data-remove]')?.dataset.remove;
  if (!r) return;
  const [k, v] = r.split(':');
  if (k === 'q') set({ q: '' });
  else if (k === 'cat') set({ categories: filters.categories.filter((c) => c !== v) });
  else if (k === 'colour') set({ colours: filters.colours.filter((c) => c !== v) });
  else if (k === 'brand') set({ brand: '' });
  else if (k === 'finish') set({ finish: '' });
});

const toggle = (list: string[], v: string) => (list.includes(v) ? list.filter((x) => x !== v) : [...list, v]);

// ---------- Opening a material (?m=<base>&v=<colour>, so it can be linked) ----------
/** Open a card on the first colour that matches the filters. */
function openBase(b: Base) {
  const matching = matchingVariants(b, filters);
  const v = matching.find((x) => x.id === b.cover) ?? matching[0] ?? b.variants[0];
  detail.open(b, v);
  setOpen(b, v);
}

function openFromLink(id: string, variantId: string | null) {
  // Older links point straight at a material id: find the base that holds it.
  const b = all.find((x) => x.id === id) ?? all.find((x) => x.variants.some((v) => v.id === id));
  if (!b) return;
  const v = b.variants.find((x) => x.id === (variantId ?? id)) ?? b.variants[0];
  detail.open(b, v);
}

function setOpen(b: Base | null, v?: Variant) {
  const p = new URLSearchParams(location.search);
  p.delete('m');
  p.delete('v');
  if (b) {
    p.set('m', b.id);
    if (v && b.variants.length > 1) p.set('v', v.id);
  }
  const qs = p.toString();
  history.replaceState(history.state, '', qs ? `?${qs}` : location.pathname);
}
