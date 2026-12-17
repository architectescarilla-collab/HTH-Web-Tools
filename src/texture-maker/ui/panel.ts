import { CATEGORIES, PATTERNS, getPattern } from '../patterns';
import { layout } from '../render/texture';
import { normalise, type TextureState } from '../state';

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;

/**
 * Wires the side panel's inputs to the texture state.
 * Typing updates the preview live; leaving a field writes the cleaned-up
 * value back (e.g. rows rounded to an even number for stretcher bond).
 */
export function bindPanel(initial: TextureState, onChange: (s: TextureState) => void) {
  let state = normalise(initial);

  const el = {
    pattern: $<HTMLSelectElement>('pattern'),
    rows: $<HTMLInputElement>('rows'),
    cols: $<HTMLInputElement>('cols'),
    size: $<HTMLParagraphElement>('size-readout'),
    matColor: $<HTMLInputElement>('material-color'),
    matHex: $<HTMLInputElement>('material-hex'),
    tileW: $<HTMLInputElement>('tile-w'),
    tileH: $<HTMLInputElement>('tile-h'),
    jointSize: $<HTMLInputElement>('joint-size'),
    jointColor: $<HTMLInputElement>('joint-color'),
    jointHex: $<HTMLInputElement>('joint-hex'),
  };

  // Pattern list, grouped by category (empty categories hidden).
  for (const cat of CATEGORIES) {
    const items = PATTERNS.filter((p) => p.category === cat);
    if (!items.length) continue;
    const group = document.createElement('optgroup');
    group.label = cat;
    for (const p of items) group.append(new Option(p.name, p.id));
    el.pattern.append(group);
  }

  const num = (input: HTMLInputElement) => parseFloat(input.value);

  /** Push state into every input. */
  function writeInputs() {
    el.pattern.value = state.patternId;
    el.rows.value = String(state.rows);
    el.cols.value = String(state.cols);
    el.tileW.value = String(state.tileW);
    el.tileH.value = String(state.tileH);
    el.jointSize.value = String(state.joint.size);
    setColor(el.matColor, el.matHex, state.material.color);
    setColor(el.jointColor, el.jointHex, state.joint.color);
    const p = getPattern(state.patternId);
    el.rows.step = String(p.rowStep ?? 1);
    el.cols.step = String(p.colStep ?? 1);
  }

  function emit() {
    const rep = layout(state);
    const p = getPattern(state.patternId);
    const typedRows = num(el.rows);
    const snapped = Number.isFinite(typedRows) && typedRows !== state.rows && p.rowStep;
    el.size.textContent = `${Math.round(rep.width)} × ${Math.round(rep.height)} mm`;
    if (snapped) el.size.textContent += ` · rows rounded to ${state.rows}`;
    el.size.classList.toggle('is-warning', Boolean(snapped));
    onChange(state);
  }

  /** Read all inputs into a fresh state (invalid entries keep the old value). */
  function readInputs(): TextureState {
    const keep = (v: number, old: number) => (Number.isFinite(v) ? v : old);
    return normalise({
      ...state,
      rows: keep(num(el.rows), state.rows),
      cols: keep(num(el.cols), state.cols),
      tileW: keep(num(el.tileW), state.tileW),
      tileH: keep(num(el.tileH), state.tileH),
      joint: { ...state.joint, size: keep(num(el.jointSize), state.joint.size) },
    });
  }

  const numberInputs = [el.rows, el.cols, el.tileW, el.tileH, el.jointSize];
  for (const input of numberInputs) {
    input.addEventListener('input', () => {
      state = readInputs();
      emit();
    });
    input.addEventListener('change', () => {
      state = readInputs();
      writeInputs();
      emit();
    });
  }

  el.pattern.addEventListener('change', () => {
    const p = getPattern(el.pattern.value);
    // Keep the user's tile size; start rows/columns from the pattern's defaults.
    state = normalise({ ...state, patternId: p.id, rows: p.defaults.rows, cols: p.defaults.cols });
    writeInputs();
    emit();
  });

  bindColor(el.matColor, el.matHex, (c) => {
    state = { ...state, material: { ...state.material, color: c } };
    emit();
  });
  bindColor(el.jointColor, el.jointHex, (c) => {
    state = { ...state, joint: { ...state.joint, color: c } };
    emit();
  });

  writeInputs();
  emit();
}

function setColor(swatch: HTMLInputElement, hex: HTMLInputElement, color: string) {
  swatch.value = color;
  hex.value = color.toUpperCase();
}

/** Accepts "#abc", "abc", "#aabbcc" or "aabbcc"; returns "#aabbcc" or null. */
export function parseHex(v: string): string | null {
  const m = v.trim().replace(/^#/, '').match(/^([0-9a-f]{3}|[0-9a-f]{6})$/i);
  if (!m) return null;
  const h = m[1].length === 3 ? [...m[1]].map((c) => c + c).join('') : m[1];
  return `#${h.toLowerCase()}`;
}

function bindColor(swatch: HTMLInputElement, hex: HTMLInputElement, set: (c: string) => void) {
  swatch.addEventListener('input', () => {
    hex.value = swatch.value.toUpperCase();
    set(swatch.value);
  });
  hex.addEventListener('input', () => {
    const c = parseHex(hex.value);
    if (c) {
      swatch.value = c;
      set(c);
    }
  });
  hex.addEventListener('change', () => {
    // Tidy or revert whatever was typed.
    hex.value = swatch.value.toUpperCase();
  });
}
