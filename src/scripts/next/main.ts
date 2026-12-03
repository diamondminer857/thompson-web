/** The 2027 homepage's script: size the fitted type, then wire the page. */
import { fit } from './fit';
import { initMotion } from './motion';
import { initUi } from './ui';

const root = document.documentElement;
/** Set before first paint by `Next.astro`; absent under `prefers-reduced-motion`. */
const motion = root.classList.contains('motion');
const face = (name: string) => getComputedStyle(root).getPropertyValue(name);

// Type is measured in the real faces, so both have to be in first.
Promise.all([document.fonts.load(`800 1em ${face('--font-display')}`), document.fonts.load(`700 1em ${face('--font-body')}`)])
  .catch(() => {})
  .then(() => {
    fit();
    initUi(motion);
    if (motion) initMotion(!root.classList.contains('ready'));
    root.classList.add('ready');
  });
