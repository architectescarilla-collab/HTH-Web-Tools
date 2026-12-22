import { SYNCED_TICKS } from './data';

/**
 * Which tasks are ticked. The ticks in data.json are the starting point, and changes made here are
 * kept in this browser on top of them, so a data refresh never wipes someone's own ticks.
 *
 * Only this file knows where ticks live: to share them between people, replace `load` and `save`.
 */
const KEY = 'hth-package-tracker:ticks';

/** Task id -> date ticked, or null for a synced tick that was cleared here. */
type Changes = Record<string, string | null>;

function load(): Changes {
  try {
    return JSON.parse(localStorage.getItem(KEY) ?? '{}') ?? {};
  } catch {
    return {};
  }
}

function save(): boolean {
  try {
    localStorage.setItem(KEY, JSON.stringify(changes));
    return true;
  } catch {
    return false;
  }
}

const changes = load();

export const isDone = (id: string): boolean => (id in changes ? changes[id] !== null : id in SYNCED_TICKS);
/** YYYY-MM-DD, or '' when it isn't ticked or has no date. */
export const tickedOn = (id: string): string => (id in changes ? changes[id] : SYNCED_TICKS[id]) ?? '';

/** Returns false if the browser refused to store it. */
export function setDone(id: string, done: boolean, date: string): boolean {
  if (done) changes[id] = date;
  else if (id in SYNCED_TICKS) changes[id] = null;
  else delete changes[id];
  return save();
}
