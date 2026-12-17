import { getPattern } from '../patterns';
import type { PatternDef } from '../patterns/types';
import { layout } from '../render/texture';
import { NO_TINT, normalise, type TextureState } from '../state';
import { AdjustmentsPopover, adjustSummary } from './adjustments';
import { getMaterialImage } from '../material-image';
import { patternIcon } from './icons';
import { bindMaterial } from './material';
import { PatternPicker } from './picker';

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;

/**
 * Wires the side panel's inputs to the texture state.
 * Typing updates the preview live; leaving a field writes the cleaned-up
 * value back (e.g. rows rounded to an even number for stretcher bond).
 */
export function bindPanel(initial: TextureState, onChange: (s: TextureState) => void) {
  let state = normalise(initial);

  const el = {
    patternBtn: $<HTMLButtonElement>('pattern-btn'),
    patternName: $<HTMLSpanElement>('pattern-name'),
    patternCat: $<HTMLSpanElement>('pattern-cat'),
    patternIcon: $<HTMLImageElement>('pattern-icon'),
    wLabel: $<HTMLSpanElement>('tile-w-label'),
    hLabel: $<HTMLSpanElement>('tile-h-label'),
    fitNote: $<HTMLParagraphElement>('fit-note'),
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
    adjustBtn: $<HTMLButtonElement>('adjust-btn'),
    adjustSummary: $<HTMLSpanElement>('adjust-summary'),
    tintColor: $<HTMLInputElement>('tint-color'),
    tintHex: $<HTMLInputElement>('tint-hex'),
    tintReset: $<HTMLButtonElement>('tint-reset'),
    countFields: $<HTMLDivElement>('count-fields'),
    jointGroup: $<HTMLElement>('joint-group'),
    plainHint: $<HTMLParagraphElement>('plain-hint'),
    plainHintText: $<HTMLSpanElement>('plain-hint-text'),
    plainMatch: $<HTMLButtonElement>('plain-match'),
  };

  /**
   * With None and a real-size image, the image's own repeat in mm, so the
   * texture can be sized to a whole number of repeats. Null otherwise.
   */
  function plainImageRepeat(s: TextureState): { w: number; h: number } | null {
    const img = getMaterialImage();
    const o = s.material.image;
    if (!getPattern(s.patternId).plain || s.material.kind !== 'upload' || !img || !o || o.mode !== 'continuous') {
      return null;
    }
    const r = (v: number) => Math.round(v * 10) / 10;
    return { w: r(o.widthMm), h: r((o.widthMm * img.height) / img.width) };
  }

  const picker = new PatternPicker(el.patternBtn, (p: PatternDef) => {
    // Patterns differ a lot (bricks vs hexagons), so start from the pattern's own sizes.
    state = normalise({ ...state, patternId: p.id, ...p.defaults });
    // None with a real-size image: start at exactly one image, so it repeats seamlessly.
    const imgRep = plainImageRepeat(state);
    if (imgRep) state = { ...state, tileW: imgRep.w, tileH: imgRep.h };
    // Defaults assume a 10 mm joint; with another joint, settle on sizes that fit.
    const rep = layout(state);
    if (rep.adjusted) state = { ...state, tileW: rep.tileW, tileH: rep.tileH };
    fitMessage = '';
    writeInputs();
    emit();
  });

  const material = bindMaterial({
    get: () => state,
    set(next, commit) {
      state = normalise(next);
      if (commit) writeInputs();
      else material.sync();
      emit();
    },
  });

  const adjustments = new AdjustmentsPopover(el.adjustBtn, {
    get: () => state,
    set(next) {
      state = normalise(next);
      adjustments.sync();
      writeAdjustSummary();
      emit();
    },
  });

  function writeAdjustSummary() {
    const text = adjustSummary(state.adjust);
    el.adjustSummary.textContent = text;
    el.adjustBtn.title = text;
    el.adjustBtn.classList.toggle('is-set', text !== 'None');
  }

  /** Shown after a size was changed to fit the pattern; cleared on the next edit. */
  let fitMessage = '';

  const num = (input: HTMLInputElement) => parseFloat(input.value);

  /** Push state into every input. */
  function writeInputs() {
    const p = getPattern(state.patternId);
    el.patternName.textContent = p.name;
    el.patternCat.textContent = p.plain ? 'Plain material' : p.category;
    // None has no tiles: rows, columns and joints don't apply.
    el.countFields.hidden = Boolean(p.plain);
    el.jointGroup.hidden = Boolean(p.plain);
    el.patternIcon.src = patternIcon(p, 60);
    picker.setCurrent(p.id);
    const [wl, hl] = p.sizeLabels ?? ['Width', 'Height'];
    el.wLabel.textContent = wl;
    el.hLabel.textContent = hl;
    el.rows.value = String(state.rows);
    el.cols.value = String(state.cols);
    el.tileW.value = String(state.tileW);
    el.tileH.value = String(state.tileH);
    el.jointSize.value = String(state.joint.size);
    setColor(el.matColor, el.matHex, state.material.color);
    setColor(el.jointColor, el.jointHex, state.joint.color);
    setColor(el.tintColor, el.tintHex, state.tint);
    el.tintReset.disabled = state.tint === NO_TINT;
    writeAdjustSummary();
    adjustments.sync();
    el.rows.step = String(p.rowStep ?? 1);
    el.cols.step = String(p.colStep ?? 1);
    material.sync();
  }

  function emit() {
    const rep = layout(state);
    const p = getPattern(state.patternId);
    const notes: string[] = [];
    const typedRows = num(el.rows);
    const typedCols = num(el.cols);
    if (p.rowStep && Number.isFinite(typedRows) && typedRows !== state.rows) notes.push(`rows → ${state.rows}`);
    if (p.colStep && Number.isFinite(typedCols) && typedCols !== state.cols) notes.push(`columns → ${state.cols}`);
    const mm1 = (v: number) => Math.round(v * 10) / 10; // same rounding as Save / Revit size
    el.size.textContent = [`${mm1(rep.width)} × ${mm1(rep.height)} mm`, ...notes].join(' · ');
    el.size.classList.toggle('is-warning', notes.length > 0);

    const fit = rep.adjusted
      ? `${p.name} needs ${rep.tileW} × ${rep.tileH} mm to repeat evenly`
      : fitMessage;
    el.fitNote.textContent = fit;
    el.fitNote.hidden = !fit;

    const imgRep = plainImageRepeat(state);
    const whole = (a: number, b: number) => Math.abs(a / b - Math.round(a / b)) < 0.002 && a >= b * 0.999;
    const seamless = !imgRep || (whole(state.tileW, imgRep.w) && whole(state.tileH, imgRep.h));
    el.plainHint.hidden = seamless;
    if (imgRep && !seamless) {
      el.plainHintText.textContent =
        `The image repeats every ${imgRep.w} × ${imgRep.h} mm. Use whole multiples of that for a seamless texture.`;
    }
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
      fitMessage = '';
      state = readInputs();
      emit();
    });
    input.addEventListener('change', () => {
      state = readInputs();
      // Commit sizes the pattern had to adjust, so what you see is what Save exports.
      const rep = layout(state);
      if (rep.adjusted) {
        fitMessage = `Size set to ${rep.tileW} × ${rep.tileH} mm so ${getPattern(state.patternId).name} repeats evenly`;
        state = { ...state, tileW: rep.tileW, tileH: rep.tileH };
      }
      writeInputs();
      emit();
    });
  }

  el.plainMatch.addEventListener('click', () => {
    const imgRep = plainImageRepeat(state);
    if (!imgRep) return;
    state = normalise({ ...state, tileW: imgRep.w, tileH: imgRep.h });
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
  bindColor(el.tintColor, el.tintHex, (c) => {
    state = { ...state, tint: c };
    el.tintReset.disabled = c === NO_TINT;
    emit();
  });
  el.tintReset.addEventListener('click', () => {
    state = { ...state, tint: NO_TINT };
    writeInputs();
    emit();
  });

  writeInputs();
  emit();

  return {
    /** Redraw the panel and preview, e.g. after the saved image finishes loading. */
    refresh() {
      writeInputs();
      emit();
    },
    /** Replace all settings (e.g. from an opened settings file). */
    load(next: TextureState) {
      state = normalise(next);
      fitMessage = '';
      writeInputs();
      emit();
    },
  };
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
