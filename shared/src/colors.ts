// Colour arithmetic for hand-picked colours: how readable a colour is on a background, and how
// different two colours look. Plain functions with no dependencies, so the web app can use them
// and the server's tests can check them.

/** Red, green and blue, each 0 to 255. */
type Rgb = [number, number, number];

/** "#3a7bd5" → [58, 123, 213]. Also takes the short form, "#fff". */
export function hexToRgb(hex: string): Rgb {
  const digits = hex.length === 4 ? [...hex.slice(1)].map((d) => d + d).join("") : hex.slice(1);
  const value = Number.parseInt(digits, 16);
  return [(value >> 16) & 255, (value >> 8) & 255, value & 255];
}

/** [58, 123, 213] → "#3a7bd5". Values are rounded and kept between 0 and 255. */
export function rgbToHex(rgb: Rgb): string {
  return `#${rgb
    .map((c) =>
      Math.round(Math.min(255, Math.max(0, c)))
        .toString(16)
        .padStart(2, "0"),
    )
    .join("")}`;
}

/** Moves a colour towards black (amount -1) or white (amount 1); 0 leaves it as it is. */
export function mix(hex: string, amount: number): string {
  const target = amount < 0 ? 0 : 255;
  const t = Math.abs(amount);
  return rgbToHex(hexToRgb(hex).map((c) => c + (target - c) * t) as Rgb);
}

/** A colour channel without the screen's gamma: how much light it really gives, 0 to 1. */
const linear = (c: number) => {
  const s = c / 255;
  return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
};

/** How bright a colour is to the eye, from 0 (black) to 1 (white), as WCAG defines it. */
export function relativeLuminance(hex: string): number {
  const [r, g, b] = hexToRgb(hex).map(linear) as Rgb;
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** WCAG contrast ratio of two colours: 1 (the same) to 21 (black on white). */
export function contrastRatio(a: string, b: string): number {
  const [light, dark] = [relativeLuminance(a), relativeLuminance(b)].sort((x, y) => y - x) as [
    number,
    number,
  ];
  return (light + 0.05) / (dark + 0.05);
}

/**
 * The colour, darkened on a light background or lightened on a dark one, just enough to reach
 * `minRatio` contrast with the background. Charts use it so that a pale hand-picked colour still
 * shows on a white card. A colour that already stands out comes back unchanged.
 */
export function withContrast(hex: string, background: string, minRatio: number): string {
  const direction = relativeLuminance(background) > 0.5 ? -1 : 1;
  for (let step = 0; step <= 20; step++) {
    const candidate = mix(hex, (direction * step) / 20);
    if (contrastRatio(candidate, background) >= minRatio) return candidate;
  }
  return mix(hex, direction);
}

/** A colour in CIELAB: lightness, then green–red and blue–yellow. Distances in it follow the eye. */
function toLab(hex: string): [number, number, number] {
  const [r, g, b] = hexToRgb(hex).map(linear) as Rgb;
  // sRGB → XYZ (D65 white), relative to the white point.
  const x = (0.4124 * r + 0.3576 * g + 0.1805 * b) / 0.95047;
  const y = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  const z = (0.0193 * r + 0.1192 * g + 0.9505 * b) / 1.08883;
  const f = (t: number) => (t > 216 / 24389 ? Math.cbrt(t) : ((24389 / 27) * t + 16) / 116);
  return [116 * f(y) - 16, 500 * (f(x) - f(y)), 200 * (f(y) - f(z))];
}

const degrees = (radians: number) => (radians * 180) / Math.PI;
const radians = (degrees: number) => (degrees * Math.PI) / 180;

/**
 * How different two colours look, as the CIEDE2000 formula measures it: 0 for the same colour,
 * about 2 for the smallest difference most people notice side by side, 100 for black and white.
 * It weighs hue, lightness and saturation the way the eye does, which a plain distance between
 * hex values doesn't.
 */
export function colorDifference(hexA: string, hexB: string): number {
  const [l1, a1, b1] = toLab(hexA);
  const [l2, a2, b2] = toLab(hexB);

  const meanChroma = (Math.hypot(a1, b1) + Math.hypot(a2, b2)) / 2;
  const g = 0.5 * (1 - Math.sqrt(meanChroma ** 7 / (meanChroma ** 7 + 25 ** 7)));
  const a1p = (1 + g) * a1;
  const a2p = (1 + g) * a2;
  const c1 = Math.hypot(a1p, b1);
  const c2 = Math.hypot(a2p, b2);
  const hue = (a: number, b: number) =>
    a === 0 && b === 0 ? 0 : (degrees(Math.atan2(b, a)) + 360) % 360;
  const h1 = hue(a1p, b1);
  const h2 = hue(a2p, b2);

  let dh = 0;
  if (c1 * c2 !== 0) {
    dh = h2 - h1;
    if (dh > 180) dh -= 360;
    else if (dh < -180) dh += 360;
  }
  const dL = l2 - l1;
  const dC = c2 - c1;
  const dH = 2 * Math.sqrt(c1 * c2) * Math.sin(radians(dh / 2));

  const meanL = (l1 + l2) / 2;
  const meanC = (c1 + c2) / 2;
  let meanH = h1 + h2;
  if (c1 * c2 !== 0) {
    if (Math.abs(h1 - h2) > 180) meanH += meanH < 360 ? 360 : -360;
    meanH /= 2;
  }

  const t =
    1 -
    0.17 * Math.cos(radians(meanH - 30)) +
    0.24 * Math.cos(radians(2 * meanH)) +
    0.32 * Math.cos(radians(3 * meanH + 6)) -
    0.2 * Math.cos(radians(4 * meanH - 63));
  const rotation = 30 * Math.exp(-(((meanH - 275) / 25) ** 2));
  const rc = 2 * Math.sqrt(meanC ** 7 / (meanC ** 7 + 25 ** 7));
  const sl = 1 + (0.015 * (meanL - 50) ** 2) / Math.sqrt(20 + (meanL - 50) ** 2);
  const sc = 1 + 0.045 * meanC;
  const sh = 1 + 0.015 * meanC * t;
  const rt = -Math.sin(radians(2 * rotation)) * rc;

  return Math.sqrt((dL / sl) ** 2 + (dC / sc) ** 2 + (dH / sh) ** 2 + rt * (dC / sc) * (dH / sh));
}

/**
 * Below this difference, two colours count as hard to tell apart in a chart. Between the app's
 * ready-made colours, neighbours like blue and indigo or green and lime measure 10 to 13, and
 * pairs that read clearly, like red and pink, 16 or more.
 */
export const LOOK_ALIKE_BELOW = 15;

/** Every pair of items whose colours (hex) are hard to tell apart, in the items' order. */
export function findLookAlikes<T extends { color: string }>(items: readonly T[]): [T, T][] {
  const pairs: [T, T][] = [];
  items.forEach((a, i) => {
    for (const b of items.slice(i + 1)) {
      if (colorDifference(a.color, b.color) < LOOK_ALIKE_BELOW) pairs.push([a, b]);
    }
  });
  return pairs;
}
