// Refreshes src/package-tracker/data.json from the Furniture package type tracker page
// (the Claude artifact's index.html). Usage:
//   npm run sync:packages                 reads ../furniture-tracker/index.html
//   npm run sync:packages -- <file.html>  reads another copy
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const source = resolve(process.argv[2] ?? join(root, '../furniture-tracker/index.html'));
const html = readFileSync(source, 'utf8');

function pick(label, pattern) {
  const match = html.match(pattern);
  if (!match) throw new Error(`Couldn't find ${label} in ${source}. Has the page's layout changed?`);
  return JSON.parse(match[1]);
}

const tasks = pick('the task list', /^const DATA = (\[.*\]);\s*$/m);
const renamed = pick('the renamed files', /^const REN = (\[.*\]);\s*$/m);
const state = pick('the saved ticks', /<script id="state" type="application\/json">([\s\S]*?)<\/script>/);

const ids = new Set(tasks.map((t) => t.id));
if (ids.size !== tasks.length) throw new Error('Two tasks share an id, so their ticks would clash.');

// Ticked task id -> date ticked ('' when the page has no date for it).
const ticked = Object.fromEntries((state.done ?? []).filter((id) => ids.has(id)).map((id) => [id, state.when?.[id] ?? '']));

const lines = (rows) => `[\n${rows.map((r) => `    ${JSON.stringify(r)}`).join(',\n')}\n  ]`;
writeFileSync(
  join(root, 'src/package-tracker/data.json'),
  `{\n  "tasks": ${lines(tasks)},\n  "renamed": ${lines(renamed)},\n  "ticked": ${JSON.stringify(ticked, null, 2).replace(/\n/g, '\n  ')}\n}\n`,
);
console.log(`${tasks.length} types, ${renamed.length} renamed files, ${Object.keys(ticked).length} ticks -> src/package-tracker/data.json`);
