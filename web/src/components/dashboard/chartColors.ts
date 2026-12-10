import { useComputedColorScheme, useMantineTheme } from "@mantine/core";
import {
  colorDifference,
  findLookAlikes,
  isPaletteColor,
  LOOK_ALIKE_BELOW,
  withContrast,
  type Color,
  type PaletteColor,
} from "@workhub/shared";

/** A shade of a Mantine colour, from 0 (lightest) to 9 (darkest). */
type Shade = 0 | 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9;

/**
 * Which shade (0 to 9) of each colour the charts draw bars with. One shade for all colours
 * doesn't work: Mantine's usual shade 6 of yellow, lime or teal is too pale on a white card. So
 * each colour has its own, chosen so that bars stand out from the card (3:1 contrast, except
 * yellow on white, which can't get there and still look yellow) and all colours look about
 * equally strong. The values were checked with a colour-contrast and colour-blindness script
 * against the card's background in both colour schemes.
 */
const SHADES: Record<"light" | "dark", Record<PaletteColor, Shade>> = {
  light: {
    gray: 7,
    red: 6,
    pink: 6,
    grape: 6,
    violet: 6,
    indigo: 6,
    blue: 6,
    cyan: 7,
    teal: 7,
    green: 8,
    lime: 9,
    yellow: 7,
    orange: 7,
  },
  dark: {
    gray: 5,
    red: 7,
    pink: 6,
    grape: 6,
    violet: 5,
    indigo: 5,
    blue: 6,
    cyan: 7,
    teal: 7,
    green: 8,
    lime: 8,
    yellow: 9,
    orange: 7,
  },
};

export interface ChartColors {
  /** The card's background. Stacked bars have a thin gap of it between their parts. */
  surface: string;
  /** The faint lines behind the bars that mark the values (10, 20, 30...). */
  grid: string;
  /** The line the bars stand on. */
  baseline: string;
  /** Tasks without a group: a quiet gray, lighter than a group coloured gray. */
  noGroup: string;
  /** Charts with a single series, like how long tasks took: the app's main colour. */
  accent: string;
  /** The bar colour for a group's colour. */
  series: (color: Color) => string;
}

/**
 * A colour picked by hand is drawn as it is, unless it's too pale for a white card (or too dark
 * for a dark one): then it's darkened (or lightened) just enough to reach the same 3:1 contrast.
 */
const MIN_CONTRAST = 3;

/** Chart colours for the current colour scheme (light or dark). */
export function useChartColors(): ChartColors {
  const theme = useMantineTheme();
  const scheme = useComputedColorScheme("light");
  const { gray, dark } = theme.colors;
  const surface = scheme === "dark" ? dark[6] : theme.white;
  const series = (color: Color) =>
    isPaletteColor(color)
      ? theme.colors[color][SHADES[scheme][color]]
      : withContrast(color, surface, MIN_CONTRAST);

  return scheme === "dark"
    ? {
        surface,
        grid: dark[5],
        baseline: dark[4],
        noGroup: dark[3],
        accent: series("indigo"),
        series,
      }
    : {
        surface,
        grid: gray[2],
        baseline: gray[4],
        noGroup: gray[5],
        accent: series("indigo"),
        series,
      };
}

/**
 * The groups whose colours are hard to tell apart in the charts, in pairs. It compares the
 * colours as the charts draw them in the current colour scheme.
 */
export function useLookAlikeGroups<T extends { color: Color }>(groups: readonly T[]): [T, T][] {
  const colors = useChartColors();
  const drawn = groups.map((group) => ({ group, color: colors.series(group.color) }));
  return findLookAlikes(drawn).map(([a, b]) => [a.group, b.group]);
}

/**
 * A function that names the groups whose colour looks like `color` in the charts, leaving out
 * the group `exceptId` (the one being recoloured). For a warning while you pick a colour.
 */
export function useGroupsLookingLike(
  groups: readonly { id: number; name: string; color: Color }[],
): (color: Color, exceptId?: number) => string[] {
  const colors = useChartColors();
  return (color, exceptId) => {
    const drawn = colors.series(color);
    return groups
      .filter((group) => group.id !== exceptId)
      .filter((group) => colorDifference(drawn, colors.series(group.color)) < LOOK_ALIKE_BELOW)
      .map((group) => group.name);
  };
}
