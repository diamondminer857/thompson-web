/**
 * Build-time numbers for display type (Unbounded 800, uppercase), so the page
 * is laid out right before any script runs: `fit.ts` then measures the real
 * font in the browser and replaces them. The side bearings are also what
 * `fit.ts` keeps in Safari, whose canvas does not report where a glyph's ink is.
 *
 * Per glyph, in em: [advance, left side bearing, right side bearing], measured
 * with canvas `measureText` on the font the site ships.
 *
 * ponytail: no kerning pairs, so a line with A, V, T or Y next to each other
 * comes out up to 7 % long (never short: the estimate cannot overflow). Add the
 * pairs if the page ever has to be exact without JavaScript.
 */
const GLYPHS: Record<string, [number, number, number]> = {
  A: [0.9766, -0.001, -0.001], B: [0.895, 0.0436, 0.0296], C: [0.9416, 0.0346, 0.029],
  D: [0.936, 0.0648, 0.0344], E: [0.8028, 0.0436, 0.0476], F: [0.7808, 0.0648, 0.037],
  G: [0.97, 0.0354, 0.0512], H: [0.9468, 0.0648, 0.0648], I: [0.3624, 0.0648, 0.0648],
  J: [0.815, 0.0154, 0.0558], K: [0.8824, 0.0648, -0.0072], L: [0.7724, 0.0648, 0.02],
  M: [1.2554, 0.0648, 0.0648], N: [0.9834, 0.0648, 0.0648], O: [0.9704, 0.0344, 0.0344],
  P: [0.8254, 0.0648, 0.0184], Q: [0.9712, 0.0344, 0.0352], R: [0.863, 0.0648, 0.0196],
  S: [0.8566, 0.0356, 0.0326], T: [0.8288, 0.02, 0.02], U: [0.8836, 0.0548, 0.0556],
  V: [0.9514, -0.001, -0.001], W: [1.3752, 0.0092, 0.0092], X: [0.8962, -0.0124, -0.0124],
  Y: [0.9398, 0.0032, 0.004], Z: [0.819, 0.0424, 0.0426],
  0: [0.9354, 0.0388, 0.0388], 1: [0.5358, 0.0154, 0.0688], 2: [0.8498, 0.0308, 0.0428],
  3: [0.8504, 0.0248, 0.0408], 4: [0.8798, 0.0246, 0.0344], 5: [0.8174, 0.0276, 0.0354],
  6: [0.8674, 0.0406, 0.0382], 7: [0.7688, 0.0146, 0.0272], 8: [0.9052, 0.0402, 0.0402],
  9: [0.8674, 0.0382, 0.0396],
  ' ': [0.2418, 0, 0], '.': [0.314, 0.031, 0.031], ',': [0.3162, 0.0312, 0.033],
  '@': [1.056, 0.0302, 0.0264], "'": [0.2906, 0.0316, 0.0316], '’': [0.3098, 0.041, 0.0196],
  '!': [0.3376, 0.0446, 0.0446], '?': [0.7218, 0.0148, 0.0226], '/': [0.4722, 0.0128, 0.0128],
  ':': [0.3388, 0.045, 0.045], '-': [0.3774, 0.0526, 0.0526], '(': [0.4102, 0.0326, 0.0186],
  ')': [0.4102, 0.0186, 0.0326], '&': [0.9612, 0.0274, -0.0164],
};

/** The site's display letter-spacing, in em. */
const TRACKING = -0.02;

/** A glyph the table lacks is taken as its unaccented letter (Ě as E), then as an N. */
function glyph(char: string) {
  return GLYPHS[char] ?? GLYPHS[char.normalize('NFD')[0]] ?? GLYPHS.N;
}

const chars = (text: string) => [...text.trim().toUpperCase()];

/** How far the first glyph's ink sits inside its box, in em. */
export function bearing(text: string): number {
  return glyph(chars(text)[0] ?? 'N')[1];
}

/** The same for the last glyph, at the line's right end. */
export function trailing(text: string): number {
  return glyph(chars(text).at(-1) ?? 'N')[2];
}

/** Width of a line's ink in em: its font-size is the column's width over this. */
export function inkEm(text: string): number {
  const line = chars(text);
  const advance = line.reduce((sum, char) => sum + glyph(char)[0], 0);
  return +(advance - bearing(text) - trailing(text) + TRACKING * (line.length - 1)).toFixed(4);
}

/**
 * Break a line in two at the space nearest its middle, for a title or a
 * sentence too long to be set huge on one line.
 */
export function balance(text: string, longest = 14): string[] {
  const line = text.trim();
  if (line.length <= longest || !line.includes(' ')) return [line];
  const breaks = [...line.matchAll(/ /g)].map((space) => space.index);
  const at = breaks.reduce((best, index) =>
    Math.abs(index - line.length / 2) < Math.abs(best - line.length / 2) ? index : best,
  );
  return [line.slice(0, at), line.slice(at + 1)];
}
