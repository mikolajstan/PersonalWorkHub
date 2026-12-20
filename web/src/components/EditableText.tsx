import { Textarea, type TextareaProps } from "@mantine/core";
import { IconPencil } from "@tabler/icons-react";
import { useRef, type CSSProperties } from "react";
import { useDraft } from "../lib/useDraft";
import classes from "./inline-edit.module.css";

interface EditableTextProps extends Omit<TextareaProps, "value" | "onChange" | "onSave"> {
  value: string;
  /** Saves the new text. If it returns a promise that fails, the text goes back to `value`. */
  onSave: (value: string) => unknown;
  /** Font size of the text, e.g. a page title. */
  fontSize?: string;
  /** Font weight: bold (600) for titles and names, 400 for plain text such as a checklist step. */
  fontWeight?: number;
  /** More style for the text itself, e.g. struck through for a ticked step. */
  inputStyle?: CSSProperties;
}

/**
 * Text that looks like a heading or a label but can be clicked and edited. It saves when you
 * press Enter or click elsewhere, and goes back to the old value if left empty, if you press
 * Escape, or if the API refuses the change (e.g. a group name that's already taken).
 *
 * It's a one-line text that wraps when it's too long, rather than an input that cuts it off,
 * so long titles stay readable on a phone. Line breaks aren't allowed: Enter saves instead.
 * A small pencil at its end shows it can be edited (clearer under the pointer, gone while typing);
 * it's outlined in the app's colour while editing.
 */
export function EditableText({
  value,
  onSave,
  fontSize,
  fontWeight = 600,
  inputStyle,
  ...props
}: EditableTextProps) {
  const [draft, setDraft] = useDraft(value);
  // Escape leaves the field without saving. A ref (not state) because the blur that follows
  // runs straight away, before React re-renders with new state.
  const cancelled = useRef(false);

  return (
    <Textarea
      variant="unstyled"
      classNames={{ wrapper: classes.inline }}
      autosize
      minRows={1}
      styles={{
        input: {
          fontWeight,
          fontSize,
          lineHeight: 1.3,
          minHeight: 0,
          paddingBlock: 2,
          ...inputStyle,
        },
      }}
      {...inlinePencil}
      {...props}
      value={draft}
      // A pasted line break becomes a space.
      onChange={(event) => setDraft(event.currentTarget.value.replace(/\s*\n\s*/g, " "))}
      onBlur={() => {
        if (cancelled.current) {
          cancelled.current = false;
          return;
        }
        const trimmed = draft.trim();
        if (!trimmed) setDraft(value);
        else if (trimmed !== value) {
          const result = onSave(trimmed);
          if (result instanceof Promise) result.catch(() => setDraft(value));
        }
      }}
      onKeyDown={(event) => {
        if (event.key === "Enter") {
          event.preventDefault(); // no line break
          event.currentTarget.blur();
        }
        if (event.key === "Escape") {
          cancelled.current = true;
          setDraft(value);
          event.currentTarget.blur();
        }
      }}
    />
  );
}

/**
 * The pencil at the end of a field edited in place (EditableText, a checklist step), as props for
 * a Mantine input. It lets clicks through to the field. inline-edit.module.css makes it faint, a
 * little stronger under the pointer, and hides it while typing.
 */
export const inlinePencil = {
  rightSection: <IconPencil size={14} className={classes.pencil} aria-hidden />,
  rightSectionWidth: 24,
  rightSectionPointerEvents: "none",
} as const;
