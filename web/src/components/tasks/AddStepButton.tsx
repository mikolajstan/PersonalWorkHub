import { Button, TextInput } from "@mantine/core";
import { IconPlus } from "@tabler/icons-react";
import { useState } from "react";

/**
 * "Add step" for a checklist: a button, like every other "Add …" in the app. Clicked, it turns
 * into a box for the step's text, which stays open after Enter so several steps can be typed in
 * a row. Escape, or leaving it empty, turns it back into the button.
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
      <Button
        mt={4}
        size="xs"
        variant="light"
        w="fit-content"
        leftSection={<IconPlus size={14} />}
        onClick={() => setOpen(true)}
      >
        Add step
      </Button>
    );
  }

  return (
    <TextInput
      size="xs"
      mt={4}
      autoFocus
      placeholder="The step, then Enter"
      aria-label="New checklist step"
      value={text}
      onChange={(event) => setText(event.currentTarget.value)}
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
