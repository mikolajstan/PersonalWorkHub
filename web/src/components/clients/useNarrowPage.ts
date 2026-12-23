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

/**
 * Whether a card of a client's or project's page is open. As last left; until it's been folded or
 * unfolded, open beside the tasks and folded above them (`narrow`), where it would push them down.
 */
export function useCardFold(card: "passport" | "projects" | "clientPassport", narrow: boolean) {
  const [chosen, setChosen] = useLocalStorage<Partial<Record<typeof card, boolean>>>({
    key: "workhub.cardFolds",
    defaultValue: {},
    getInitialValueInEffect: false,
  });
  const open = chosen[card] ?? !narrow;
  return { open, toggle: () => setChosen((current) => ({ ...current, [card]: !open })) };
}
