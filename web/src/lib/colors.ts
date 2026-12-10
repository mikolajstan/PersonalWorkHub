import type { MantineTheme } from "@mantine/core";
import { isPaletteColor, type Color } from "@workhub/shared";

/**
 * CSS for a group's or tag's colour, for dots and swatches. A ready-made colour becomes Mantine's
 * variable for its main shade, which follows the colour scheme; a hex colour stays as it is.
 */
export const colorCss = (color: Color) =>
  isPaletteColor(color) ? `var(--mantine-color-${color}-filled)` : color;

/** A colour as hex, e.g. to start the colour picker from. Ready-made colours give their main shade. */
export const colorHex = (theme: MantineTheme, color: Color) =>
  isPaletteColor(color) ? theme.colors[color][6] : color;

/** "Netivo and Agency look alike", and with more pairs "…, and so do Foo and Bar". */
export function lookAlikeSentence(pairs: readonly (readonly [string, string])[]): string {
  const [first, ...rest] = pairs.map(([a, b]) => `${a} and ${b}`);
  return `${first} look alike${rest.map((pair) => `, and so do ${pair}`).join("")}`;
}

/** The warning while picking a group's colour: "Looks like Netivo and Agency on the dashboard." */
export function groupColorWarning(lookingLike: string[]): string | null {
  if (lookingLike.length === 0) return null;
  const names =
    lookingLike.length === 1
      ? lookingLike[0]
      : `${lookingLike.slice(0, -1).join(", ")} and ${lookingLike.at(-1)}`;
  return `Looks like ${names} on the dashboard. A more different colour keeps the charts readable.`;
}
