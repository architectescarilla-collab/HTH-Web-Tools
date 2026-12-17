/**
 * Shared open/close behaviour for the panel's pop-overs: the trigger toggles,
 * ✕ / Escape / a click outside closes, and `place` keeps it beside its button.
 */
export function attachPopover(
  root: HTMLElement,
  trigger: HTMLElement,
  opts: { onOpen?: () => void; place?: () => void } = {},
) {
  const isOpen = () => !root.hidden;

  function open() {
    opts.onOpen?.();
    root.hidden = false;
    trigger.setAttribute('aria-expanded', 'true');
    if (window.innerWidth > 640) opts.place?.();
  }

  function close() {
    root.hidden = true;
    trigger.setAttribute('aria-expanded', 'false');
  }

  trigger.addEventListener('click', () => (isOpen() ? close() : open()));
  root.querySelector('[data-close]')?.addEventListener('click', close);
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && isOpen()) close();
  });
  document.addEventListener('pointerdown', (e) => {
    const t = e.target as Node;
    if (isOpen() && !root.contains(t) && !trigger.contains(t)) close();
  });
  window.addEventListener('resize', () => {
    if (isOpen() && window.innerWidth > 640) opts.place?.();
  });

  return { open, close, isOpen };
}
