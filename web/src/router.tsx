import { createBrowserRouter, Navigate } from "react-router";
import { AppLayout } from "./layout/AppLayout";
import { ChangeLogPage } from "./pages/ChangeLogPage";
import { ClientPage } from "./pages/ClientPage";
import { ClientsPage } from "./pages/ClientsPage";
import { DashboardPage } from "./pages/DashboardPage";
import { NotFoundPage } from "./pages/NotFoundPage";
import { ProjectPage } from "./pages/ProjectPage";
import { SettingsPage } from "./pages/SettingsPage";
import { TasksPage } from "./pages/TasksPage";
import { TerminalPage } from "./terminal/TerminalPage";

/**
 * Every page of the app. They all render inside AppLayout, in place of its <Outlet />.
 * `:id` is a URL parameter: on /clients/12, the page reads it with useParams() and gets "12".
 * A task isn't a page: any page can open one in a side panel with ?task=12 (see TaskDrawer).
 * /terminal is the exception, without AppLayout: the terminal in a window of its own (popout.ts).
 */
export const router = createBrowserRouter([
  {
    path: "/",
    element: <AppLayout />,
    children: [
      { index: true, element: <Navigate to="/tasks" replace /> },
      { path: "tasks", element: <TasksPage /> },
      { path: "clients", element: <ClientsPage /> },
      { path: "clients/:id", element: <ClientPage /> },
      { path: "projects/:id", element: <ProjectPage /> },
      { path: "dashboard", element: <DashboardPage /> },
      { path: "settings", element: <SettingsPage /> },
      { path: "settings/changes", element: <ChangeLogPage /> },
      { path: "*", element: <NotFoundPage /> },
    ],
  },
  { path: "/terminal", element: <TerminalPage /> },
]);
