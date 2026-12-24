import { useLocalStorage } from "@mantine/hooks";

/** The most entries remembered as unfolded; the ones unfolded longest ago are dropped first. */
const REMEMBERED = 2000;

/** Where the open time entries are remembered. */
export const OPEN_TIME_ENTRIES = "workhub.taskPanel.openTimeEntries";

/**
 * Which note entries (or, under another key, time entries) are shown in full, remembered in this
 * browser, so they're still unfolded after looking at another task.
 */
export function useOpenEntries(key = "workhub.taskPanel.openEntries") {
  const [ids, setIds] = useLocalStorage<number[]>({
    key,
    defaultValue: [],
    getInitialValueInEffect: false,
  });
  const openIds = new Set(ids);

  return {
    isOpen: (id: number) => openIds.has(id),
    allOpen: (wanted: number[]) => wanted.length > 0 && wanted.every((id) => openIds.has(id)),
    setOpen: (changed: number[], open: boolean) =>
      setIds((current) => {
        const others = current.filter((id) => !changed.includes(id));
        return open ? [...others, ...changed].slice(-REMEMBERED) : others;
      }),
  };
}
