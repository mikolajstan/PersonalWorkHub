import {
  IdParamsSchema,
  NotificationListQuerySchema,
  NotificationListSchema,
  NotificationReadAllResultSchema,
  NotificationReadAllSchema,
  NotificationSchema,
  NotificationUpdateSchema,
} from "@workhub/shared";
import type { Db } from "../db";
import { defineRoute, type ApiContext } from "../http/route";
import { listNotifications, markPoppedUp, readAll, setRead } from "../services/notifications";

export function notificationRoutes(api: ApiContext, { db }: { db: Db }): void {
  const tag = "Notifications";

  defineRoute(
    api,
    {
      method: "get",
      path: "/notifications",
      tag,
      summary: "List notifications",
      description:
        "What the bell in the top bar lists, newest first: alerts whose time came, things that were deleted, and changes the API refused. Reading the list first adds the alerts whose time has come since the last read, so there's no need to wait for a timer.",
      query: NotificationListQuerySchema,
      response: NotificationListSchema,
    },
    ({ query }) => listNotifications(db, query),
  );

  defineRoute(
    api,
    {
      method: "post",
      path: "/notifications/:id/pop-up",
      tag,
      summary: "Claim a notification's pop-up",
      description:
        "Marks that a pop-up shows the notification now. Only the first call succeeds, so when the app is open in two tabs or browsers, only one of them pops it up.",
      params: IdParamsSchema,
      response: NotificationSchema,
      errors: {
        404: "The notification does not exist.",
        409: "It has already popped up (already_popped_up).",
      },
    },
    ({ params }) => markPoppedUp(db, params.id),
  );

  defineRoute(
    api,
    {
      method: "patch",
      path: "/notifications/:id",
      tag,
      summary: "Mark a notification as read or unread",
      params: IdParamsSchema,
      body: NotificationUpdateSchema,
      response: NotificationSchema,
      errors: { 404: "The notification does not exist." },
    },
    ({ params, body }) => setRead(db, params.id, body.read),
  );

  defineRoute(
    api,
    {
      method: "post",
      path: "/notifications/read-all",
      tag,
      summary: "Mark all notifications as read",
      body: NotificationReadAllSchema,
      response: NotificationReadAllResultSchema,
    },
    ({ body }) => ({ marked: readAll(db, body.upToId) }),
  );
}
