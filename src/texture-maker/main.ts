import { loadStoredImage, setMaterialImage } from './material-image';
import { Preview, type ViewMode } from './render/preview';
import { loadState, saveState, type TextureState } from './state';
import { bindPanel } from './ui/panel';
import { SavePopover } from './ui/save';

const stage = document.getElementById('stage') as HTMLCanvasElement;

const preview = new Preview(stage);

// Sphere / Plane view pill. A viewing preference, so it's kept on its own
// (not in settings files). Sphere is the default.
const VIEW_KEY = 'hth-texture-maker:view';
const viewButtons = [...document.querySelectorAll<HTMLButtonElement>('[data-view]')];
function setView(mode: ViewMode) {
  preview.setMode(mode);
  for (const b of viewButtons) {
    const on = b.dataset.view === mode;
    b.classList.toggle('is-active', on);
    b.setAttribute('aria-checked', String(on));
  }
  try {
    localStorage.setItem(VIEW_KEY, mode);
  } catch {
    /* not fatal */
  }
}
for (const b of viewButtons) b.addEventListener('click', () => setView(b.dataset.view as ViewMode));
let savedView: string | null = null;
try {
  savedView = localStorage.getItem(VIEW_KEY);
} catch {
  /* blocked storage */
}
setView(savedView === 'plane' ? 'plane' : 'sphere');

let saveTimer = 0;
const initial = loadState();
let current = initial;
const controls = bindPanel(initial, (s: TextureState) => {
  current = s;
  preview.update(s);
  // Remember the last settings between visits.
  clearTimeout(saveTimer);
  saveTimer = window.setTimeout(() => saveState(s), 300);
});

new SavePopover(document.getElementById('save-btn') as HTMLButtonElement, {
  get: () => current,
  load: (s) => controls.load(s),
});

// Bring back the last uploaded image (kept in this browser only).
if (initial.material.image) {
  void loadStoredImage().then((img) => {
    if (img) {
      setMaterialImage(img);
      controls.refresh();
    }
  });
}
