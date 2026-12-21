import type { ComponentType } from "react";
import { createBrowserRouter, Navigate } from "react-router";
import { AppLayout } from "./layout/AppLayout";
import { NotFoundPage } from "./pages/NotFoundPage";
import { TasksPage } from "./pages/TasksPage";

/**
 * Every page of the app. They all render inside AppLayout, in place of its <Outlet />.
 * `:id` is a URL parameter: on /clients/12, the page reads it with useParams() and gets "12".
 * A task isn't a page: any page can open one in a side panel with ?task=12 (see TaskDrawer).
 * /terminal is the exception, without AppLayout: the terminal in a window of its own (popout.ts).
 *
 * Only the Tasks page, the one that opens first, comes with the app's main script. The others are
 * loaded the first time they're opened (`lazy`: Vite builds each into a file of its own), so the
 * app starts with less to download and run. The router waits for that file before it shows the
 * page, so there's no blank moment, and after that the page is ready at once.
 */
/** A route's `lazy`: loads a module and uses one of its exports as the page. */
function page<M>(load: () => Promise<M>, name: keyof M) {
  return async () => ({ Component: (await load())[name] as ComponentType });
}

export const router = createBrowserRouter([
  {
    path: "/",
    element: <AppLayout />,
    children: [
      { index: true, element: <Navigate to="/tasks" replace /> },
      { path: "tasks", element: <TasksPage /> },
      { path: "my-day", lazy: page(() => import("./pages/MyDayPage"), "MyDayPage") },
      { path: "clients", lazy: page(() => import("./pages/ClientsPage"), "ClientsPage") },
      { path: "clients/:id", lazy: page(() => import("./pages/ClientPage"), "ClientPage") },
      { path: "projects/:id", lazy: page(() => import("./pages/ProjectPage"), "ProjectPage") },
      { path: "dashboard", lazy: page(() => import("./pages/DashboardPage"), "DashboardPage") },
      { path: "review", lazy: page(() => import("./pages/ReviewPage"), "ReviewPage") },
      { path: "settings", lazy: page(() => import("./pages/SettingsPage"), "SettingsPage") },
      {
        path: "settings/changes",
        lazy: page(() => import("./pages/ChangeLogPage"), "ChangeLogPage"),
      },
      { path: "*", element: <NotFoundPage /> },
    ],
  },
  { path: "/terminal", lazy: page(() => import("./terminal/TerminalPage"), "TerminalPage") },
]);
