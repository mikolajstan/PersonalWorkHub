import { SettingsSchema, SettingsUpdateSchema, type Settings } from "@workhub/shared";
import type { Db } from "../db";
import { defineRoute, type ApiContext } from "../http/route";
import { logUpdate, type LoggedField } from "../services/change-log";
import { getSettings, updateSettings } from "../services/settings";
import type { TerminalManager } from "../terminal/manager";

export function settingsRoutes(
  api: ApiContext,
  { db, terminal }: { db: Db; terminal: TerminalManager },
): void {
  const tag = "Settings";
  // The log level announces itself (lib/log.ts setLogLevel).
  const loggedFields: LoggedField<Settings>[] = [
    { key: "stuckAfterDays", label: "Days before a task counts as stuck" },
    { key: "logRetentionDays", label: "Days of log files kept" },
    {
      key: "terminalEnabled",
      label: "Terminal module",
      format: (enabled) => (enabled ? "on" : "off"),
    },
    { key: "agentGuidelines", label: "Agent guidelines", long: true },
    {
      key: "agentGuidelinesDefault",
      label: "Built-in agent guidelines",
      format: (builtIn) => (builtIn ? "in use" : "not in use"),
    },
  ];

  defineRoute(
    api,
    {
      method: "get",
      path: "/settings",
      tag,
      summary: "Read the settings",
      response: SettingsSchema,
    },
    () => getSettings(db),
  );

  defineRoute(
    api,
    {
      method: "patch",
      path: "/settings",
      tag,
      summary: "Change settings",
      description:
        "Only the settings you send change. Switching the terminal module off closes its open terminals.",
      body: SettingsUpdateSchema,
      response: SettingsSchema,
    },
    ({ body }) => {
      const before = getSettings(db);
      const settings = updateSettings(db, body);
      logUpdate("settings", "", before, settings, loggedFields);
      if (body.terminalEnabled === false) terminal.closeAll();
      return settings;
    },
  );
}
