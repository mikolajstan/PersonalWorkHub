import {
  colorDifference,
  contrastRatio,
  findLookAlikes,
  LOOK_ALIKE_BELOW,
  withContrast,
} from "@workhub/shared";
import { describe, expect, it } from "vitest";

// Mantine's main shades of a few ready-made colours.
const BLUE = "#228be6";
const INDIGO = "#4c6ef5";
const RED = "#fa5252";
const PINK = "#e64980";

describe("colour arithmetic", () => {
  it("measures contrast like WCAG", () => {
    expect(contrastRatio("#000000", "#ffffff")).toBeCloseTo(21);
    expect(contrastRatio("#ffffff", "#ffffff")).toBe(1);
    // The short form, as Mantine writes white.
    expect(contrastRatio("#000", "#fff")).toBeCloseTo(21);
  });

  it("measures how different colours look", () => {
    expect(colorDifference(BLUE, BLUE)).toBe(0);
    expect(colorDifference("#000000", "#ffffff")).toBeCloseTo(100, 0);
    // The same pair measures the same either way round.
    expect(colorDifference(BLUE, INDIGO)).toBeCloseTo(colorDifference(INDIGO, BLUE));
  });

  it("calls neighbours like blue and indigo look-alikes, but not red and pink", () => {
    expect(colorDifference(BLUE, INDIGO)).toBeLessThan(LOOK_ALIKE_BELOW);
    expect(colorDifference(RED, PINK)).toBeGreaterThan(LOOK_ALIKE_BELOW);

    const groups = [
      { name: "Netivo", color: BLUE },
      { name: "My clients", color: RED },
      { name: "Agency", color: INDIGO },
    ];
    expect(findLookAlikes(groups).map(([a, b]) => [a.name, b.name])).toEqual([
      ["Netivo", "Agency"],
    ]);
  });

  it("darkens a pale colour just enough to show on a white card", () => {
    const paleYellow = "#fff3bf";
    const drawn = withContrast(paleYellow, "#ffffff", 3);
    expect(contrastRatio(drawn, "#ffffff")).toBeGreaterThanOrEqual(3);
    expect(drawn).not.toBe(paleYellow);
    // A colour that already stands out is left alone.
    expect(withContrast("#1971c2", "#ffffff", 3)).toBe("#1971c2");
    // On a dark card, a dark colour is lightened instead.
    const lightened = withContrast("#1a1b40", "#2e2e2e", 3);
    expect(contrastRatio(lightened, "#2e2e2e")).toBeGreaterThanOrEqual(3);
  });
});
