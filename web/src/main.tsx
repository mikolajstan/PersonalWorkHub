// Entry point of the web app: sets up the providers every page relies on, then draws the router.
import "@mantine/core/styles.css";
import "@mantine/dates/styles.css";
import "@mantine/notifications/styles.css";

import { MantineProvider } from "@mantine/core";
import { Notifications } from "@mantine/notifications";
import { QueryClientProvider } from "@tanstack/react-query";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { RouterProvider } from "react-router";
import { queryClient } from "./api/queryClient";
import classes from "./layout/notifications.module.css";
import { router } from "./router";
import { theme } from "./theme";

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    {/* Mantine: the component library (buttons, layout, forms) and the light/dark theme. */}
    <MantineProvider theme={theme} defaultColorScheme="auto">
      {/* Where pop-up messages appear: alerts, "was deleted" with Undo, and refused changes. */}
      <Notifications position="top-right" classNames={classes} />
      <QueryClientProvider client={queryClient}>
        {/* React Router: decides which page to show for the current address. */}
        <RouterProvider router={router} />
      </QueryClientProvider>
    </MantineProvider>
  </StrictMode>,
);
