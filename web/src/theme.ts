import { ActionIcon, Button, createTheme, SegmentedControl } from "@mantine/core";
import type { AppTheme } from "./lib/appTheme";

/** The classic look: Mantine's own style with indigo. */
export const theme = createTheme({
  primaryColor: "indigo",
  defaultRadius: "md",
});

// Apple's system fonts where they exist (San Francisco on a Mac), then the usual fallbacks.
const appleFonts =
  '-apple-system, BlinkMacSystemFont, "SF Pro Text", "Inter", "Segoe UI", Roboto, system-ui, sans-serif';

/**
 * The Liquid Glass look: Apple's blue, rounder corners and pill-shaped buttons. The see-through
 * panels and the background are in glass.css, which only applies while this look is on.
 */
export const glassTheme = createTheme({
  primaryColor: "blue",
  defaultRadius: "lg",
  fontFamily: appleFonts,
  headings: { fontFamily: appleFonts, fontWeight: "700" },
  components: {
    Button: Button.extend({ defaultProps: { radius: "xl" } }),
    ActionIcon: ActionIcon.extend({ defaultProps: { radius: "xl" } }),
    SegmentedControl: SegmentedControl.extend({ defaultProps: { radius: "xl" } }),
  },
});

export const themeFor = (appTheme: AppTheme) => (appTheme === "glass" ? glassTheme : theme);
