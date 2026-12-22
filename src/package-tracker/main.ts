import { CATEGORIES, RENAMED, STATUS, TASKS, type Category, type Status, type Task } from './data';
import { isDone, setDone, tickedOn } from './ticks';

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const esc = (s: string) =>
  s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
const isoDate = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const daysAgo = (n: number) => {
  const d = new Date();
  d.setDate(d.getDate() - n);
  return d;
};

const VIEWS = ['dashboard', 'tracker', 'renamed'] as const;
type View = (typeof VIEWS)[number];

const GROUPS: { key: string; label: string; statuses?: Status[] }[] = [
  { key: 'all', label: 'All' },
  { key: 'has', label: 'Has type', statuses: ['has'] },
  { key: 'lack', label: 'Lacking', statuses: ['add', 'new'] },
  { key: 'rem', label: 'Remove', statuses: ['remove', 'retire'] },
  { key: 'ren', label: 'Rename', statuses: ['rename'] },
];

/** "Has type" entries already match the inventory; everything else is work to do. */
const WORK = TASKS.filter((t) => t.s !== 'has');

// ---------- Filters (a viewing preference, kept in this browser) ----------
const UI_KEY = 'hth-package-tracker:ui';
const ui = {
  cat: 'bar' as Category,
  group: 'all',
  search: '',
  hideDone: false,
  rfa: '',
  sort: 'h1',
  fileCat: 'all',
  fileSort: 'h1',
  fileShow: 'all',
};
try {
  Object.assign(ui, JSON.parse(localStorage.getItem(UI_KEY) ?? '{}'));
} catch {
  // Unreadable or blocked storage: start from the defaults.
}
function saveUi() {
  try {
    localStorage.setItem(UI_KEY, JSON.stringify(ui));
  } catch {
    // Storage is blocked: filters just reset on reload.
  }
}

// ---------- Tracker ----------
type Order<T> = (a: T, b: T) => number;
const byName: Order<Task> = (a, b) => a.n.localeCompare(b.n) || a.t.localeCompare(b.t);
const byStatus: Order<Task> = (a, b) => STATUS[a.s].order - STATUS[b.s].order || byName(a, b);
const byH1: Order<Task> = (a, b) => a.i - b.i;
const TASK_SORTS: Record<string, Order<Task>> = {
  h1: byH1,
  status: byStatus,
  az: byName,
  za: (a, b) => byName(b, a),
  type: (a, b) => a.t.localeCompare(b.t) || a.n.localeCompare(b.n),
  recent: (a, b) => tickedOn(b.id).localeCompare(tickedOn(a.id)) || byName(a, b),
  todo: (a, b) => Number(isDone(a.id)) - Number(isDone(b.id)) || byStatus(a, b),
};

function visibleTasks(): Task[] {
  const q = ui.search.trim().toLowerCase();
  const statuses = GROUPS.find((g) => g.key === ui.group)?.statuses;
  return TASKS.filter(
    (t) =>
      t.c === ui.cat &&
      (!statuses || statuses.includes(t.s)) &&
      !(ui.hideDone && isDone(t.id)) &&
      (!ui.rfa || t.n === ui.rfa) &&
      (!q || [t.n, t.t, t.f, t.d].join(' ').toLowerCase().includes(q)),
  ).sort(TASK_SORTS[ui.sort] ?? byH1);
}

function card(t: Task): string {
  const { label, detail } = STATUS[t.s];
  const done = isDone(t.id);
  const sub = t.s === 'rename' ? `currently “${esc(t.o ?? '')}”` : detail;
  return `<article class="card card--${t.s}${done ? ' is-done' : ''}">
    <div class="card__top">
      <div><div class="card__status">${label}</div>${sub ? `<div class="card__sub">${sub}</div>` : ''}</div>
      <input type="checkbox" class="check" data-id="${t.id}"${done ? ' checked' : ''} aria-label="Done: ${esc(t.n)} – ${esc(t.t)}" />
    </div>
    <div class="card__body">
      <div class="muted">RFA name</div>
      <div class="card__name">${esc(t.n)}.rfa</div>
      ${t.f ? `<div class="card__was">now: ${esc(t.f)}.rfa</div>` : ''}
      <div class="muted">RFA type</div>
      <div class="card__type">${esc(t.t)}</div>
      ${t.d ? `<div class="muted">Description</div><div class="card__was">${esc(t.d)}</div>` : ''}
    </div>
  </article>`;
}

function drawTracker() {
  const inCat = TASKS.filter((t) => t.c === ui.cat);
  const work = inCat.filter((t) => t.s !== 'has');

  $('categories').innerHTML = CATEGORIES.map(([key, label]) => {
    const left = WORK.filter((t) => t.c === key && !isDone(t.id)).length;
    return `<button type="button" class="pill" data-cat="${key}" aria-pressed="${ui.cat === key}">${label}<span>${left} to do</span></button>`;
  }).join('');

  $('groups').innerHTML = GROUPS.map(({ key, label, statuses }) => {
    const n = statuses ? inCat.filter((t) => statuses.includes(t.s)).length : inCat.length;
    return `<button type="button" class="chip" data-group="${key}" aria-pressed="${ui.group === key}">${label} ${n}</button>`;
  }).join('');

  const names = [...new Set(inCat.map((t) => t.n))].sort((a, b) => a.localeCompare(b));
  if (!names.includes(ui.rfa)) ui.rfa = '';
  $('rfa').innerHTML =
    `<option value="">All RFAs (${names.length})</option>` +
    names.map((n) => `<option value="${esc(n)}">${esc(n)}</option>`).join('');
  $<HTMLSelectElement>('rfa').value = ui.rfa;

  const finished = work.filter((t) => isDone(t.id)).length;
  $('progress-bar').style.width = `${work.length ? (finished / work.length) * 100 : 100}%`;
  $('progress-text').textContent = `${finished} of ${work.length} tasks done`;

  const left = (...s: Status[]) => work.filter((t) => s.includes(t.s) && !isDone(t.id)).length;
  $('summary').innerHTML = (
    [
      ['Lacking types to add', left('add', 'new')],
      ['Types to remove', left('remove', 'retire')],
      ['Types to rename', left('rename')],
      ['Already have the type', inCat.length - work.length],
    ] as const
  )
    .map(([label, n]) => `<div><b>${n}</b>${label}</div>`)
    .join('');

  $('cards').innerHTML =
    visibleTasks().map(card).join('') || '<p class="empty">Nothing here with these filters.</p>';
}

// ---------- Dashboard ----------
interface FileProgress {
  name: string;
  cat: Category;
  order: number;
  total: number;
  done: number;
  isNew: boolean;
}

function fileProgress(): FileProgress[] {
  const files = new Map<string, FileProgress>();
  for (const t of WORK) {
    let f = files.get(t.n);
    if (!f) files.set(t.n, (f = { name: t.n, cat: t.c, order: t.i, total: 0, done: 0, isNew: false }));
    f.order = Math.min(f.order, t.i);
    f.total++;
    if (isDone(t.id)) f.done++;
    if (t.s === 'new') f.isNew = true;
  }
  return [...files.values()];
}

const share = (f: FileProgress) => f.done / f.total;
const isFinished = (f: FileProgress) => f.done === f.total;
const fileAz: Order<FileProgress> = (a, b) => a.name.localeCompare(b.name);
const FILE_SORTS: Record<string, Order<FileProgress>> = {
  h1: (a, b) => a.order - b.order,
  unfinished: (a, b) => Number(isFinished(a)) - Number(isFinished(b)) || share(b) - share(a) || fileAz(a, b),
  az: fileAz,
  za: (a, b) => fileAz(b, a),
  most: (a, b) => share(b) - share(a) || fileAz(a, b),
  least: (a, b) => share(a) - share(b) || fileAz(a, b),
  size: (a, b) => b.total - a.total || fileAz(a, b),
};
const FILE_SHOW: Record<string, (f: FileProgress) => boolean> = {
  all: () => true,
  open: (f) => !isFinished(f),
  finished: isFinished,
  existing: (f) => !f.isNew,
  new: (f) => f.isNew,
};

function progressRow(label: string, tasks: Task[]): string {
  const done = tasks.filter((t) => isDone(t.id)).length;
  const width = tasks.length ? (done / tasks.length) * 100 : 0;
  return `<div class="row"><div>${label}</div><div class="row__bar"><i style="width:${width}%"></i></div><div class="row__n">${done} / ${tasks.length}</div></div>`;
}

function drawDashboard() {
  const done = WORK.filter((t) => isDone(t.id));
  const files = fileProgress();
  const finished = files.filter(isFinished).length;
  const weekStart = isoDate(daysAgo(6));

  $('d-pct').textContent = `${WORK.length ? Math.round((done.length / WORK.length) * 100) : 100}%`;
  $('d-line').textContent =
    `${done.length} of ${WORK.length} tasks done. ${TASKS.length - WORK.length} types already matched the inventory at the start.`;
  $('d-stats').innerHTML = [
    [done.length, 'tasks done'],
    [WORK.length - done.length, 'tasks left'],
    [`${finished} / ${files.length}`, 'RFA files finished'],
    [done.filter((t) => tickedOn(t.id) >= weekStart).length, 'ticked in the last 7 days'],
  ]
    .map(([n, label]) => `<div><b>${n}</b><span>${label}</span></div>`)
    .join('');

  $('d-category').innerHTML = CATEGORIES.map(([key, label]) => ({ label, tasks: WORK.filter((t) => t.c === key) }))
    .filter(({ tasks }) => tasks.length)
    .map(({ label, tasks }) => progressRow(label, tasks))
    .join('');
  const kinds: [string, Status][] = [
    ['Add types', 'add'],
    ['New RFAs', 'new'],
    ['Rename types', 'rename'],
    ['Remove types', 'remove'],
    ['Retire RFAs', 'retire'],
  ];
  $('d-type').innerHTML = kinds.map(([label, s]) => progressRow(label, WORK.filter((t) => t.s === s))).join('');

  const days = Array.from({ length: 14 }, (_, i) => daysAgo(13 - i));
  const counts = days.map((d) => done.filter((t) => tickedOn(t.id) === isoDate(d)).length);
  const max = Math.max(1, ...counts);
  $('d-days').innerHTML = counts
    .map((n, i) => `<div title="${isoDate(days[i])}: ${n}">${n || ''}<i style="height:${(n / max) * 100}%"></i></div>`)
    .join('');
  $('d-day-labels').innerHTML = days
    .map((d, i) => `<span>${i % 2 ? '' : `${d.getDate()}/${d.getMonth() + 1}`}</span>`)
    .join('');

  $('d-recent').innerHTML =
    done
      .filter((t) => tickedOn(t.id))
      .sort((a, b) => tickedOn(b.id).localeCompare(tickedOn(a.id)))
      .slice(0, 10)
      .map((t) => `<li><b>${esc(t.t)}</b> · ${esc(t.n)} · ${STATUS[t.s].label} · ${tickedOn(t.id)}</li>`)
      .join('') || '<li>Nothing ticked yet. Ticks on the Tracker show up here with their date.</li>';

  $('d-files-line').textContent = `${finished} of ${files.length} RFA files with work have every task ticked.`;
  $('d-files').innerHTML =
    files
      .filter((f) => (ui.fileCat === 'all' || f.cat === ui.fileCat) && (FILE_SHOW[ui.fileShow] ?? FILE_SHOW.all)(f))
      .sort(FILE_SORTS[ui.fileSort] ?? FILE_SORTS.h1)
      .map(
        (f) =>
          `<div class="file"><div>${esc(f.name)}</div><div class="track"><i style="width:${share(f) * 100}%"></i></div><div class="row__n">${f.done}/${f.total}</div></div>`,
      )
      .join('') || '<p class="empty">No RFA files match these filters.</p>';
}

// ---------- Renamed ----------
function drawRenamed() {
  $('renamed-line').textContent =
    `${RENAMED.length} RFA files saved into _Sorted Furniture Packages under their H1 names, with any type fixes noted. Originals in Furniture Packages are unchanged.`;
  $('renamed-rows').innerHTML = RENAMED.map(
    (r) => `<tr>
      <td data-label="Folder">${esc(r.folder)}</td>
      <td data-label="Old name" class="renamed__old">${esc(r.from)}</td>
      <td data-label="New name" class="renamed__new">${esc(r.to)}</td>
      <td data-label="Types">${esc(r.types.join(', '))}${r.note ? `<div class="card__was">${esc(r.note)}</div>` : ''}</td>
      <td data-label="Date">${esc(r.date)}</td>
    </tr>`,
  ).join('');
}

// ---------- CSV ----------
function downloadCsv() {
  const rows = TASKS.map((t) => {
    const { label, detail } = STATUS[t.s];
    return [
      CATEGORIES.find(([key]) => key === t.c)![1],
      detail ? `${label} (${detail})` : label,
      `${t.n}.rfa`,
      t.f ? `${t.f}.rfa` : '',
      t.t,
      t.d ?? '',
      isDone(t.id) ? 'Yes' : 'No',
      tickedOn(t.id),
    ];
  });
  rows.unshift(['Category', 'Status', 'RFA name', 'Current file', 'RFA type', 'Description', 'Done', 'Date ticked']);
  const csv = rows.map((r) => r.map((v) => `"${v.replace(/"/g, '""')}"`).join(',')).join('\r\n');
  const link = document.createElement('a');
  // The byte-order mark makes Excel read accents and dashes correctly.
  link.href = URL.createObjectURL(new Blob(['\ufeff', csv], { type: 'text/csv' }));
  link.download = `HTH Furniture Package Tracker ${isoDate(new Date())}.csv`;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
}

// ---------- Wiring ----------
const DRAW: Record<View, () => void> = { dashboard: drawDashboard, tracker: drawTracker, renamed: drawRenamed };
const currentView = (): View => VIEWS.find((v) => `#${v}` === location.hash) ?? 'dashboard';

/** Redraws the open view, keeping keyboard focus on whichever button or tick box was just used. */
function draw(refocus?: string) {
  DRAW[currentView()]();
  saveUi();
  if (refocus) document.querySelector<HTMLElement>(refocus)?.focus({ preventScroll: true });
}

function route() {
  const view = currentView();
  // Section ids differ from the hash on purpose, so the browser never scrolls past the header.
  for (const v of VIEWS) $(`view-${v}`).hidden = v !== view;
  document.querySelectorAll<HTMLElement>('.tabs a').forEach((a) => {
    if (a.dataset.view === view) a.setAttribute('aria-current', 'page');
    else a.removeAttribute('aria-current');
  });
  draw();
  scrollTo(0, 0);
}

$('categories').addEventListener('click', (e) => {
  const cat = (e.target as HTMLElement).closest<HTMLElement>('[data-cat]')?.dataset.cat;
  if (!cat) return;
  ui.cat = cat as Category;
  ui.rfa = '';
  draw(`[data-cat="${cat}"]`);
});
$('groups').addEventListener('click', (e) => {
  const group = (e.target as HTMLElement).closest<HTMLElement>('[data-group]')?.dataset.group;
  if (!group) return;
  ui.group = group;
  draw(`[data-group="${group}"]`);
});
$('cards').addEventListener('change', (e) => {
  const box = e.target as HTMLInputElement;
  const id = box.dataset.id;
  if (!id) return;
  if (!setDone(id, box.checked, isoDate(new Date())))
    $('save-note').textContent = "This browser won't store ticks, so they'll be lost when you reload.";
  draw(`[data-id="${id}"]`);
});

$('fileCat').innerHTML =
  '<option value="all">All categories</option>' +
  CATEGORIES.filter(([key]) => WORK.some((t) => t.c === key))
    .map(([key, label]) => `<option value="${key}">${label}</option>`)
    .join('');
for (const key of ['rfa', 'sort', 'fileCat', 'fileSort', 'fileShow'] as const) {
  const select = $<HTMLSelectElement>(key);
  select.value = ui[key];
  select.addEventListener('change', () => {
    ui[key] = select.value;
    draw();
  });
}
const search = $<HTMLInputElement>('search');
search.value = ui.search;
search.addEventListener('input', () => {
  ui.search = search.value;
  draw();
});
const hideDone = $<HTMLInputElement>('hideDone');
hideDone.checked = ui.hideDone;
hideDone.addEventListener('change', () => {
  ui.hideDone = hideDone.checked;
  draw();
});
$('csv').addEventListener('click', downloadCsv);

addEventListener('hashchange', route);
route();
