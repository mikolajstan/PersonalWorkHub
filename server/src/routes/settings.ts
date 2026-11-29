import { SettingsSchema, SettingsUpdateSchema } from "@workhub/shared";
import type { Db } from "../db";
import { defineRoute, type ApiContext } from "../http/route";
import { getSettings, updateSettings } from "../services/settings";

export function settingsRoutes(api: ApiContext, { db }: { db: Db }): void {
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
      description: "Only the settings you send change.",
      body: SettingsUpdateSchema,
      response: SettingsSchema,
    },
    ({ body }) => updateSettings(db, body),
  );
}
