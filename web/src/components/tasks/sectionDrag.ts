import type { DraggableSyntheticListeners } from "@dnd-kit/core";
import { createContext, useContext } from "react";

/** What a movable section's title needs to be dragged by; nothing for a section that stays put. */
export const SectionDragContext = createContext<{
  ref: (element: HTMLElement | null) => void;
  listeners: DraggableSyntheticListeners;
} | null>(null);
export const useSectionDrag = () => useContext(SectionDragContext);
