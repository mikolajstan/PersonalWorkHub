import { SettingsSchema, SettingsUpdateSchema } from "@workhub/shared";
import type { Db } from "../db";
import { defineRoute, type ApiContext } from "../http/route";
import { getSettings, updateSettings } from "../services/settings";
import type { TerminalManager } from "../terminal/manager";

export function settingsRoutes(
  api: ApiContext,
  { db, terminal }: { db: Db; terminal: TerminalManager },
): void {
  const tag = "Settings";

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
      const settings = updateSettings(db, body);
      if (body.terminalEnabled === false) terminal.closeAll();
      return settings;
    },
  );
}
