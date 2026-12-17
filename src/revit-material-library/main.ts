import { COLOUR_GROUPS, assetUrl, loadMaterials, type Material } from './data';
import { MaterialDetail } from './detail';
import {
  EMPTY_FILTERS,
  applyFilters,
  filtersFromQuery,
  filtersToQuery,
  matches,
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
  maps: [...document.querySelectorAll<HTMLButtonElement>('[data-maps]')],
  sort: $<HTMLSelectElement>('sort'),
  thumb: $<HTMLInputElement>('thumb-size'),
  reset: $<HTMLButtonElement>('reset'),
  count: $('count'),
  active: $('active-filters'),
  grid: $('grid'),
  empty: $('empty'),
  results: $('results'),
};

let all: Material[] = [];
let filters: Filters = filtersFromQuery(location.search);
const cards = new Map<string, HTMLButtonElement>();
const detail = new MaterialDetail($('detail'), {
  onClose: () => setOpenMaterial(null),
});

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
loadMaterials()
  .then(({ materials }) => {
    all = materials;
    buildCards();
    buildStaticOptions();
    render();
    const open = new URLSearchParams(location.search).get('m');
    if (open) openById(open, false);
  })
  .catch((e: Error) => {
    el.count.textContent = e.message;
  });

function buildCards() {
  const frag = document.createDocumentFragment();
  for (const m of all) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'card';
    b.setAttribute('role', 'listitem');
    b.dataset.id = m.id;
    b.title = m.name;
    const title = m.colour && m.colour !== 'TBC' ? m.colour : m.name.replace(/^HTH - /, '');
    const finish = m.finish && m.finish !== 'TBC' ? m.finish : '';
    b.innerHTML = `
      <span class="card__thumb" style="--swatch: rgb(${m.swatch.join(',')})">
        <img loading="lazy" decoding="async" alt="" src="${assetUrl(m.thumb)}" />
      </span>
      <span class="card__name">${esc(title)}</span>
      <span class="card__meta">${esc([m.category, m.brand !== 'Generic' ? m.brand : '', finish].filter(Boolean).join(' · '))}</span>
      ${m.maps.length ? `<span class="card__badge" title="Has texture maps">${m.maps.length} map${m.maps.length > 1 ? 's' : ''}</span>` : ''}`;
    // A missing thumbnail falls back to the swatch colour behind it.
    b.querySelector('img')!.addEventListener('error', (e) => ((e.target as HTMLImageElement).style.visibility = 'hidden'));
    b.addEventListener('click', () => openById(m.id, true));
    cards.set(m.id, b);
    frag.append(b);
  }
  el.grid.append(frag);
}

/** Options whose lists don't change with filtering (counts are refreshed in render). */
function buildStaticOptions() {
  // Suggested search words: the most common tags that aren't codes.
  const counts = new Map<string, number>();
  const skip = new Set(['HTH', 'TBC', 'Generic', ...all.map((m) => m.cls)]);
  for (const m of all) for (const t of m.tags) if (!skip.has(t) && t.length > 2) counts.set(t, (counts.get(t) ?? 0) + 1);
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
  const open = new URLSearchParams(location.search).get('m');
  if (open) p.set('m', open);
  const qs = p.toString();
  history.replaceState(history.state, '', qs ? `?${qs}` : location.pathname);
}

// ---------- Render sidebar counts + grid ----------
function render() {
  // Search box (don't fight the user while typing).
  if (document.activeElement !== el.search) el.search.value = filters.q;

  // Categories: CLS codes with counts given the other filters.
  const catCounts = countBy((m) => m.cls, 'categories');
  const catLabel = new Map(all.map((m) => [m.cls, m.category]));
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
  const colCounts = countBy((m) => m.colourGroup, 'colours');
  el.colours.innerHTML = COLOUR_GROUPS.map(([name, css]) => {
    const on = filters.colours.includes(name);
    const n = colCounts.get(name) ?? 0;
    return `<button type="button" class="swatch${on ? ' is-on' : ''}" data-colour="${name}" style="--c:${css}"
      title="${name} (${n})" aria-label="${name}, ${n} materials" aria-pressed="${on}" ${!n && !on ? 'disabled' : ''}></button>`;
  }).join('');

  // Brand / finish selects.
  fillSelect(el.brand, 'brand', 'All brands', (m) => m.brand);
  fillSelect(el.finish, 'finish', 'All finishes', (m) => m.finish);

  for (const b of el.maps) {
    const on = b.dataset.maps === filters.maps;
    b.classList.toggle('is-active', on);
    b.setAttribute('aria-checked', String(on));
  }
  el.sort.value = filters.sort;

  // Grid: show/hide existing cards and put them in order.
  const list = applyFilters(all, filters);
  const shown = new Set(list.map((m) => m.id));
  for (const [id, card] of cards) card.hidden = !shown.has(id);
  const frag = document.createDocumentFragment();
  for (const m of list) frag.append(cards.get(m.id)!);
  el.grid.append(frag);

  el.count.textContent = `${list.length} of ${all.length} materials`;
  el.empty.hidden = list.length > 0;
  renderActive();
}

function countBy(key: (m: Material) => string, skip: keyof Filters) {
  const out = new Map<string, number>();
  for (const m of all) if (matches(m, filters, skip)) out.set(key(m), (out.get(key(m)) ?? 0) + 1);
  return out;
}

function fillSelect(sel: HTMLSelectElement, k: 'brand' | 'finish', allLabel: string, key: (m: Material) => string) {
  const counts = countBy(key, k);
  const values = [...new Set(all.map(key))].filter(Boolean).sort((a, b) => a.localeCompare(b));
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
  const catLabel = new Map(all.map((m) => [m.cls, m.category]));
  for (const c of filters.categories) add(catLabel.get(c) ?? c, `cat:${c}`);
  for (const c of filters.colours) add(c, `colour:${c}`);
  if (filters.brand) add(filters.brand, 'brand');
  if (filters.finish) add(filters.finish, 'finish');
  if (filters.maps !== 'all') add(filters.maps === 'yes' ? 'With maps' : 'Colour only', 'maps');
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
for (const b of el.maps) b.addEventListener('click', () => set({ maps: b.dataset.maps as Filters['maps'] }));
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
  else if (k === 'maps') set({ maps: 'all' });
});

const toggle = (list: string[], v: string) => (list.includes(v) ? list.filter((x) => x !== v) : [...list, v]);

// ---------- Opening a material (?m=<id>, so it can be linked) ----------
function openById(id: string, push: boolean) {
  const m = all.find((x) => x.id === id);
  if (!m) return;
  detail.open(m);
  if (push) setOpenMaterial(id);
}

function setOpenMaterial(id: string | null) {
  const p = new URLSearchParams(location.search);
  if (id) p.set('m', id);
  else p.delete('m');
  const qs = p.toString();
  history.replaceState(history.state, '', qs ? `?${qs}` : location.pathname);
}
