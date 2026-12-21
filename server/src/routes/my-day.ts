import { MyDayOrderSchema, MyDaySchema } from "@workhub/shared";
import type { Db } from "../db";
import { defineRoute, type ApiContext } from "../http/route";
import { orderMyDay } from "../services/my-day";
import { listMyDay } from "../services/tasks";

export function myDayRoutes(api: ApiContext, { db }: { db: Db }): void {
  const tag = "My day";

  defineRoute(
    api,
    {
      method: "get",
      path: "/my-day",
      tag,
      summary: "List the tasks planned for today",
      description:
        "The tasks picked for today, in their own order (not the Tasks page's). A task is put on My day, or taken off, with `myDay` on POST /tasks or PATCH /tasks/{id}. Unfinished tasks stay from one day to the next, so ones with a `myDaySince` before `today` are left over from earlier days. Tasks finished today are listed too, and drop off tomorrow. It has nothing to do with due dates. To work on the day's tasks, take them in this order; \"today\" is the date on the computer the app runs on.",
      response: MyDaySchema,
    },
    () => listMyDay(db),
  );

  defineRoute(
    api,
    {
      method: "post",
      path: "/my-day/order",
      tag,
      summary: "Reorder My day",
      description:
        "Puts tasks in the given order on My day: the order set by dragging in the app. Tasks not sent keep their places. Not recorded in the history.",
      body: MyDayOrderSchema,
      errors: {
        400: "Invalid input, or a task isn't on My day (not_on_my_day).",
      },
    },
    ({ body }) => orderMyDay(db, body),
  );
}
