// Folding the open task's sections from the keyboard: a section's keys start a chord, and while
// they're held (or a moment after) ↓ unfolds it, ↑ folds it and → switches it. Like the other
// task shortcuts, it presses the button the user sees, so the fold is remembered as after a click.
import type { ShortcutId } from "./actions";
import { isModifier } from "./keys";
import { isTaskDrawer, layersOnScreen } from "./layers";

/** The action that folds each section, and the section's name in the panel (data-section). */
export const FOLD_SECTIONS: Partial<Record<ShortcutId, string>> = {
  foldDetails: "details",
  foldSubtasks: "subtasks",
  foldChecklist: "checklist",
  foldNotes: "notes",
  foldTime: "time",
  foldHistory: "history",
};

/** How long an arrow still counts after the letter is let go. */
const MOMENT = 1000;

interface Chord {
  section: string;
  /** The letter's place on the keyboard: its keyup names another character with Option. */
  code: string;
  /** Runs once the letter is let go. */
  timer?: ReturnType<typeof setTimeout>;
}

let chord: Chord | null = null;
/** The arrow the chord used last: its repeats stay the chord's after it has ended. */
let usedArrow: string | null = null;

/** The section in the open task's panel; none in the New task panel, or with no panel. */
const sectionElement = (section: string) =>
  document.querySelector<HTMLElement>(`[data-task-panel]:not([inert]) [data-section="${section}"]`);

/** Starts the chord of a section's keys. False: it isn't on screen, so the key isn't used. */
export function startFoldChord(section: string, code: string): boolean {
  if (!sectionElement(section)) return false;
  endChord();
  chord = { section, code };
  return true;
}

function endChord() {
  clearTimeout(chord?.timer);
  chord = null;
}

function release() {
  if (chord) chord.timer ??= setTimeout(endChord, MOMENT);
}

/** ↓ unfolds, ↑ folds, → switches, and ← does nothing. */
function fold(element: HTMLElement, arrow: string) {
  const title = element.querySelector<HTMLElement>("[data-fold-title]")!;
  const open = title.getAttribute("aria-expanded") === "true";
  const wanted = { ArrowDown: true, ArrowUp: false, ArrowRight: !open }[arrow];
  if (wanted === undefined || wanted === open) return;
  // What has the focus may be about to go.
  if (element.contains(document.activeElement)) title.focus();
  title.click();
  if (!wanted) return;
  requestAnimationFrame(() => {
    // The drawer's header stays at the top, over whatever is scrolled under it.
    const header = element
      .closest("[data-task-panel]")
      ?.querySelector<HTMLElement>(".mantine-Drawer-header");
    // Then the title again: a section taller than the panel would end up scrolled past it.
    for (const part of [element, title]) {
      part.style.scrollMarginTop = `${header?.offsetHeight ?? 0}px`;
      part.scrollIntoView({ block: "nearest" });
    }
  });
}

function keyDown(event: KeyboardEvent) {
  const arrow = event.key.startsWith("Arrow") ? event.key : null;
  // A fresh press of an arrow, so its repeats are no longer the chord's.
  if (arrow && !event.repeat) usedArrow = null;
  // The held letter or arrow repeating: nothing new, and not for anyone else.
  if (event.repeat && (event.code === chord?.code || (arrow && arrow === usedArrow))) {
    swallow(event);
    return;
  }
  if (!chord || isModifier(event.key)) return;
  const element = sectionElement(chord.section);
  // Any other key, or a menu or dialog that has come up since: the chord is over.
  if (!arrow || !element || !layersOnScreen().every(isTaskDrawer)) {
    endChord();
    return;
  }
  // Whatever is held with it: not the list's highlight, a scroll or the browser's Back.
  swallow(event);
  if (event.repeat) return;
  usedArrow = arrow;
  fold(element, arrow);
  if (chord.timer !== undefined) endChord();
}

function swallow(event: KeyboardEvent) {
  event.preventDefault();
  event.stopPropagation();
}

// Before anything else hears the keys.
window.addEventListener("keydown", keyDown, true);
window.addEventListener(
  "keyup",
  (event) => {
    // A Mac sends no keyup for a letter let go while Cmd is held, so Cmd's own counts.
    if (event.code === chord?.code || event.key === "Meta") release();
  },
  true,
);
window.addEventListener("blur", endChord);
// A click moves on to something else, a text field perhaps: the arrows are its own again.
window.addEventListener("pointerdown", endChord, true);
