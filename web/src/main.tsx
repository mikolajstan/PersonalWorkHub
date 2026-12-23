// Entry point of the web app: sets up the providers every page relies on, then draws the router.
import "@mantine/core/styles.css";
import "@mantine/dates/styles.css";
import "@mantine/notifications/styles.css";
// The space under field labels, in both looks.
import "./fields.css";
// The Liquid Glass look. Its rules only apply while <html data-theme="glass">.
import "./glass.css";

import { MantineProvider } from "@mantine/core";
import { Notifications } from "@mantine/notifications";
import { QueryClientProvider } from "@tanstack/react-query";
import { StrictMode, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { RouterProvider } from "react-router";
import { queryClient } from "./api/queryClient";
import classes from "./layout/notifications.module.css";
import { escapeLeavesFields } from "./lib/escapeLeavesFields";
import { applyAppTheme, readAppTheme, useAppTheme } from "./lib/appTheme";
import { router } from "./router";
import { themeFor } from "./theme";

// Before the app draws, so it hears Escape first.
escapeLeavesFields();

// Put the chosen look on the page before anything is drawn, so it never flashes the other one.
applyAppTheme(readAppTheme());

/** Mantine with the theme of the chosen look (Settings > App > Look). */
function ThemedApp({ children }: { children: ReactNode }) {
  const appTheme = useAppTheme();
  return (
    <MantineProvider theme={themeFor(appTheme)} defaultColorScheme="auto">
      {children}
    </MantineProvider>
  );
}

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    {/* Mantine: the component library (buttons, layout, forms) and the light/dark theme. */}
    <ThemedApp>
      {/* Where pop-up messages appear: alerts, "was deleted" with Undo, and refused changes. */}
      <Notifications position="top-right" classNames={classes} />
      <QueryClientProvider client={queryClient}>
        {/* React Router: decides which page to show for the current address. */}
        <RouterProvider router={router} />
      </QueryClientProvider>
    </ThemedApp>
  </StrictMode>,
);
