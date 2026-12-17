import { loadStoredImage, setMaterialImage } from './material-image';
import { Preview } from './render/preview';
import { loadState, saveState, type TextureState } from './state';
import { bindPanel } from './ui/panel';
import { SavePopover } from './ui/save';

const stage = document.getElementById('stage') as HTMLCanvasElement;

// The preview has its own area beside the panel (see style.css), so the
// repeat box centres in the whole canvas.
const preview = new Preview(stage, () => ({
  left: 0,
  top: 0,
  right: stage.clientWidth,
  bottom: stage.clientHeight,
}));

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
