import { useElementSize, useLocalStorage } from "@mantine/hooks";

/** Under this width, a client's or project's page has no room for two columns. */
const TWO_COLUMNS_FROM = 760;

/**
 * Whether the page is too narrow for its two columns. Measured on the page itself, not the
 * window: the task panel beside it takes much of a wide window. Put `ref` on the element to
 * measure.
 */
export function useNarrowPage() {
  const { ref, width } = useElementSize();
  // Zero until it has been measured.
  return { ref, narrow: width > 0 && width < TWO_COLUMNS_FROM };
}

/** Whether a card that folds on a narrow page is open: folded at first, then as last left. */
export function useCardFold(card: "passport" | "projects" | "clientPassport") {
  const [open, setOpen] = useLocalStorage<string[]>({
    key: "workhub.openCards",
    defaultValue: [],
    getInitialValueInEffect: false,
  });
  return {
    open: open.includes(card),
    toggle: () =>
      setOpen((current) =>
        current.includes(card) ? current.filter((name) => name !== card) : [...current, card],
      ),
  };
}
