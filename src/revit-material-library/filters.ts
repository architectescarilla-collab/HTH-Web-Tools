import { COLOUR_GROUPS, type Base, type Variant } from './data';

export interface Filters {
  q: string;
  categories: string[]; // CLS codes
  colours: string[]; // colour group names
  brand: string;
  finish: string;
  sort: 'name' | 'category' | 'used' | 'colour';
}

export const EMPTY_FILTERS: Filters = {
  q: '',
  categories: [],
  colours: [],
  brand: '',
  finish: '',
  sort: 'name',
};

/** Words typed in the search box must all appear somewhere in the variant (or its base's title). */
function matchesSearch(b: Base, v: Variant, q: string): boolean {
  const words = q.toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length) return true;
  const hay = [b.title, v.name, v.category, v.description, ...v.tags, ...v.families].join(' ').toLowerCase();
  return words.every((w) => hay.includes(w));
}

/** Does one colour of a base pass every filter except `skip`? */
export function variantMatches(b: Base, v: Variant, f: Filters, skip?: keyof Filters): boolean {
  if (skip !== 'q' && !matchesSearch(b, v, f.q)) return false;
  if (skip !== 'categories' && f.categories.length && !f.categories.includes(v.cls)) return false;
  if (skip !== 'colours' && f.colours.length && !f.colours.includes(v.colourGroup)) return false;
  if (skip !== 'brand' && f.brand && v.brand !== f.brand) return false;
  if (skip !== 'finish' && f.finish && v.finish !== f.finish) return false;
  return true;
}

/** The colours of a base that pass the filters (a base is shown if any do). */
export function matchingVariants(b: Base, f: Filters, skip?: keyof Filters): Variant[] {
  return b.variants.filter((v) => variantMatches(b, v, f, skip));
}

const colourOrder = COLOUR_GROUPS.map(([n]) => n as string);
const byTitle = (a: Base, b: Base) => a.title.localeCompare(b.title);
const uses = (b: Base) => new Set(b.variants.flatMap((v) => v.families)).size;

export function applyFilters(all: Base[], f: Filters): Base[] {
  const list = all.filter((b) => matchingVariants(b, f).length > 0);
  switch (f.sort) {
    case 'category':
      return list.sort((a, b) => a.category.localeCompare(b.category) || byTitle(a, b));
    case 'used':
      return list.sort((a, b) => uses(b) - uses(a) || byTitle(a, b));
    case 'colour':
      return list.sort(
        (a, b) =>
          colourOrder.indexOf(a.variants[0].colourGroup) - colourOrder.indexOf(b.variants[0].colourGroup) ||
          byTitle(a, b),
      );
    default:
      return list.sort(byTitle);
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
  if (f.sort !== 'name') p.set('sort', f.sort);
  return p.toString();
}

export function filtersFromQuery(search: string): Filters {
  const p = new URLSearchParams(search);
  const list = (k: string) => (p.get(k) ? p.get(k)!.split(',').filter(Boolean) : []);
  const sort = p.get('sort');
  return {
    q: p.get('q') ?? '',
    categories: list('cat'),
    colours: list('colour'),
    brand: p.get('brand') ?? '',
    finish: p.get('finish') ?? '',
    sort: sort === 'category' || sort === 'used' || sort === 'colour' ? sort : 'name',
  };
}
