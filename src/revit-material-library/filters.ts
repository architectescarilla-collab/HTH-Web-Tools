import { COLOUR_GROUPS, type Material } from './data';

export interface Filters {
  q: string;
  categories: string[]; // CLS codes
  colours: string[]; // colour group names
  brand: string;
  finish: string;
  maps: 'all' | 'yes' | 'no';
  sort: 'name' | 'category' | 'used' | 'colour';
}

export const EMPTY_FILTERS: Filters = {
  q: '',
  categories: [],
  colours: [],
  brand: '',
  finish: '',
  maps: 'all',
  sort: 'name',
};

/** Words typed in the search box must all appear somewhere in the material. */
function matchesSearch(m: Material, q: string): boolean {
  const words = q.toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length) return true;
  const hay = [m.name, m.category, m.description, ...m.tags, ...m.families].join(' ').toLowerCase();
  return words.every((w) => hay.includes(w));
}

/** Every filter except `skip` (used to count what each option would give). */
export function matches(m: Material, f: Filters, skip?: keyof Filters): boolean {
  if (skip !== 'q' && !matchesSearch(m, f.q)) return false;
  if (skip !== 'categories' && f.categories.length && !f.categories.includes(m.cls)) return false;
  if (skip !== 'colours' && f.colours.length && !f.colours.includes(m.colourGroup)) return false;
  if (skip !== 'brand' && f.brand && m.brand !== f.brand) return false;
  if (skip !== 'finish' && f.finish && m.finish !== f.finish) return false;
  if (skip !== 'maps' && f.maps === 'yes' && !m.maps.length) return false;
  if (skip !== 'maps' && f.maps === 'no' && m.maps.length) return false;
  return true;
}

const colourOrder = COLOUR_GROUPS.map(([n]) => n as string);
const byName = (a: Material, b: Material) => a.name.localeCompare(b.name);

export function applyFilters(all: Material[], f: Filters): Material[] {
  const list = all.filter((m) => matches(m, f));
  switch (f.sort) {
    case 'category':
      return list.sort((a, b) => a.category.localeCompare(b.category) || byName(a, b));
    case 'used':
      return list.sort((a, b) => b.families.length - a.families.length || byName(a, b));
    case 'colour':
      return list.sort(
        (a, b) => colourOrder.indexOf(a.colourGroup) - colourOrder.indexOf(b.colourGroup) || byName(a, b),
      );
    default:
      return list.sort(byName);
  }
}

// ---------- URL (so a filtered view can be shared as a link) ----------

export function filtersToQuery(f: Filters): string {
  const p = new URLSearchParams();
  if (f.q) p.set('q', f.q);
  if (f.categories.length) p.set('cat', f.categories.join(','));
  if (f.colours.length) p.set('colour', f.colours.join(','));
  if (f.brand) p.set('brand', f.brand);
  if (f.finish) p.set('finish', f.finish);
  if (f.maps !== 'all') p.set('maps', f.maps);
  if (f.sort !== 'name') p.set('sort', f.sort);
  return p.toString();
}

export function filtersFromQuery(search: string): Filters {
  const p = new URLSearchParams(search);
  const list = (k: string) => (p.get(k) ? p.get(k)!.split(',').filter(Boolean) : []);
  const maps = p.get('maps');
  const sort = p.get('sort');
  return {
    q: p.get('q') ?? '',
    categories: list('cat'),
    colours: list('colour'),
    brand: p.get('brand') ?? '',
    finish: p.get('finish') ?? '',
    maps: maps === 'yes' || maps === 'no' ? maps : 'all',
    sort: sort === 'category' || sort === 'used' || sort === 'colour' ? sort : 'name',
  };
}
