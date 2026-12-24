import { moveTask, type OrderableTask } from "@workhub/shared";
import { describe, expect, it } from "vitest";

const task = (
  id: number,
  effectivePriority: OrderableTask["effectivePriority"] = "none",
  dueDate: string | null = null,
  parentId: number | null = null,
): OrderableTask => ({ id, effectivePriority, effectiveDueDate: dueDate, parentId });

const ids = (tasks: OrderableTask[]) => tasks.map((t) => t.id);

describe("moving a task in a list", () => {
  // High 1, then 2 and 3 due on the 5th, then 4, 5 and 6 with no priority or due date.
  const list = [
    task(1, "high"),
    task(2, "none", "2026-12-05"),
    task(3, "none", "2026-12-05"),
    task(4),
    task(5),
    task(6),
  ];

  it("moves it among the tasks with the same priority and due date", () => {
    const move = moveTask(list, 5, 3);
    expect(ids(move.tasks)).toEqual([1, 2, 3, 6, 4, 5]);
    expect(move.ids).toEqual([6, 4, 5]);
    expect(move.stopped).toBeNull();
  });

  it("stops below a more urgent task or one due sooner", () => {
    const move = moveTask(list, 5, 0);
    expect(ids(move.tasks)).toEqual([1, 2, 3, 6, 4, 5]);
    expect(move.stopped).toBe("up");
  });

  it("stops above a less urgent task or one due later", () => {
    const move = moveTask(list, 1, 4);
    expect(ids(move.tasks)).toEqual([1, 3, 2, 4, 5, 6]);
    expect(move.ids).toEqual([3, 2]);
    expect(move.stopped).toBe("down");
  });

  it("changes nothing when it can't move", () => {
    const move = moveTask(list, 0, 3);
    expect(ids(move.tasks)).toEqual(ids(list));
    expect(move.ids).toEqual([]);
    expect(move.stopped).toBe("down");
  });

  it("sends only the top-level tasks of its place", () => {
    const withSubtask = [task(4), task(7, "none", null, 2), task(5)];
    expect(moveTask(withSubtask, 2, 0).ids).toEqual([5, 4]);
  });
});
