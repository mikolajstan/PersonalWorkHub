import { useLocalStorage } from "@mantine/hooks";

/** The movable sections of the task panel, in the order a task starts with. */
const DEFAULT_ORDER = ["checklist", "subtasks", "time", "notes", "history"] as const;
export type SectionId = (typeof DEFAULT_ORDER)[number];

/** The most tasks whose own order is remembered; the ones moved longest ago are dropped first. */
const REMEMBERED = 500;

/** The order of one task's sections, remembered in this browser once they've been dragged. */
export function useSectionOrder(taskId: number) {
  const [orders, setOrders] = useLocalStorage<[number, SectionId[]][]>({
    key: "workhub.taskPanel.sectionOrder",
    defaultValue: [],
    getInitialValueInEffect: false,
  });
  const saved = orders.find(([id]) => id === taskId)?.[1] ?? [];
  // A section added to the app after the order was saved goes at the end.
  const order: SectionId[] = [
    ...saved.filter((section) => DEFAULT_ORDER.includes(section)),
    ...DEFAULT_ORDER.filter((section) => !saved.includes(section)),
  ];

  return {
    order,
    /** `shown` is the new order of the sections on screen; one that isn't keeps its place. */
    setOrder: (shown: SectionId[]) => {
      const queue = [...shown];
      const next = order.map((section) => (shown.includes(section) ? queue.shift()! : section));
      setOrders((current) =>
        [...current.filter(([id]) => id !== taskId), [taskId, next] as [number, SectionId[]]].slice(
          -REMEMBERED,
        ),
      );
    },
  };
}
