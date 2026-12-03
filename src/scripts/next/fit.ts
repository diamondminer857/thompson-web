/**
 * Fitted headlines, as the Haven cover sets HAVEN: the ink of the line runs
 * from the left margin to the right one.
 *
 * A `[data-fit]` line gets two numbers measured off the real font: `--em`, the
 * width of its ink in em, and `--lsb`, the first glyph's side bearing. The CSS
 * does the rest (`font-size: calc(100cqi / var(--em))`, shifted left by the
 * bearing), so a resize needs no script: the container unit follows the column.
 * The numbers are there from the build as an estimate (`estimate.ts`); this
 * makes them exact once the font has loaded.
 *
 * The line's width is taken from the page itself, set at 100 px, so it is
 * kerned as the page kerns it. The canvas gives only what the page cannot:
 * where the ink of the first and last glyph sits inside its box
 * (`actualBoundingBoxLeft` and `Right`). Safari's canvas reports the glyph's
 * whole box there instead of its ink; the bearings from the build, which are
 * the font's own, then stand.
 */
const canvas = document.createElement('canvas').getContext('2d')!;
const texts = new WeakMap<Element, string>();

/** Width of `text` as `el` sets it, in em, without tracking. */
function advance(el: HTMLElement, text: string) {
  const probe = document.createElement('span');
  probe.textContent = text;
  probe.style.cssText = 'position:absolute;visibility:hidden;white-space:nowrap;font-size:100px;letter-spacing:0';
  el.append(probe);
  const width = probe.getBoundingClientRect().width / 100;
  probe.remove();
  return width;
}

export function fit(root: ParentNode = document) {
  const widest = new Map<HTMLElement, number>();
  for (const el of root.querySelectorAll<HTMLElement>('[data-fit], [data-bearing]')) {
    // A line that is not laid out at this width (the other form of the email) cannot be measured: its estimate stands.
    if (!el.getClientRects().length) continue;
    // Kept from the first run: splitting the line for animation adds a copy for screen readers.
    const text = texts.get(el) ?? el.textContent!.trim();
    texts.set(el, text);

    const style = getComputedStyle(el);
    const glyphs = [...(style.textTransform === 'uppercase' ? text.toUpperCase() : text)];
    canvas.font = `${style.fontWeight} 100px ${style.fontFamily}`;
    const first = canvas.measureText(glyphs[0]);
    const last = canvas.measureText(glyphs.at(-1)!);
    const inked = (m: TextMetrics) => m.actualBoundingBoxLeft !== 0 || Math.abs(m.actualBoundingBoxRight - m.width) > 0.01;
    const left = inked(first) ? -first.actualBoundingBoxLeft / 100 : parseFloat(style.getPropertyValue('--lsb')) || 0;
    const right = inked(last) ? (last.width - last.actualBoundingBoxRight) / 100 : parseFloat(style.getPropertyValue('--rsb')) || 0;
    el.style.setProperty('--lsb', left.toFixed(4));

    if (el.hasAttribute('data-fit')) {
      const tracking = parseFloat(style.letterSpacing) / parseFloat(style.fontSize) || 0;
      const em = (advance(el, text) - left - right + tracking * (glyphs.length - 1)).toFixed(4);
      el.style.setProperty('--em', em);
      // The column keeps its widest line: what is set at that line's size reads it (the episode
      // number under HAVEN, both lines of a show's title and the date under them).
      const column = el.closest<HTMLElement>('.fit-col');
      if (column) {
        widest.set(column, Math.max(widest.get(column) ?? 0, +em));
        column.style.setProperty('--fit-em', String(widest.get(column)));
      }
    }
    el.classList.add('is-fit');
  }
}
