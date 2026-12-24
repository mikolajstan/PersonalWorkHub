import { Textarea } from "@mantine/core";
import { useState } from "react";
import { AddButton } from "../Buttons";
import inlineClasses from "../inline-edit.module.css";

/**
 * "Add step" for a checklist: a button, like every other "Add …" in the app. Clicked, it turns
 * into a box for the step's text, which stays open after Enter so several steps can be typed in
 * a row. A long step wraps onto more lines while typing. Escape, or leaving it empty, turns it back
 * into the button.
 */
export function AddStepButton({ onAdd }: { onAdd: (text: string) => void }) {
  const [open, setOpen] = useState(false);
  const [text, setText] = useState("");

  function add() {
    const trimmed = text.trim();
    if (!trimmed) return;
    onAdd(trimmed);
    setText("");
  }

  if (!open) {
    return (
      <AddButton mt={4} onClick={() => setOpen(true)}>
        Add step
      </AddButton>
    );
  }

  return (
    <Textarea
      // Like the steps above it, which are edited in place.
      variant="unstyled"
      classNames={{ wrapper: inlineClasses.inline }}
      styles={{ input: { lineHeight: 1.3, minHeight: 0, paddingBlock: 4 } }}
      size="sm"
      mt={4}
      autosize
      minRows={1}
      autoFocus
      placeholder="The step, then Enter"
      aria-label="New checklist step"
      value={text}
      // A pasted line break becomes a space: a step is one line of text.
      onChange={(event) => setText(event.currentTarget.value.replace(/\s*\n\s*/g, " "))}
      onKeyDown={(event) => {
        if (event.key === "Enter") {
          // Enter adds the step here, instead of sending a surrounding form.
          event.preventDefault();
          add();
        } else if (event.key === "Escape") {
          event.stopPropagation(); // close the box, not the panel
          setText("");
          setOpen(false);
        }
      }}
      onBlur={() => {
        add();
        setOpen(false);
      }}
    />
  );
}
