import { Button, Modal, Stack, TextInput } from "@mantine/core";
import { useState, type ReactNode } from "react";
import { FormActions } from "./Buttons";

interface NameModalProps {
  opened: boolean;
  onClose: () => void;
  /** The pop-up's title, e.g. "New tag". */
  title: string;
  /** The button that saves, e.g. "Add tag". */
  submitLabel: string;
  placeholder?: string;
  /** Creates the item. The pop-up closes once the API has saved it, and stays open if it refuses. */
  onSubmit: (name: string) => Promise<unknown>;
  /** More fields under the name, e.g. a status's meaning. */
  children?: ReactNode;
}

/**
 * A small pop-up that asks for a name, behind every "Add …" button for things that need little
 * more than a name (tags, task statuses, projects). Everywhere in the app, something new is added
 * with a button, not with a "press Enter" box.
 */
export function NameModal({
  opened,
  onClose,
  title,
  submitLabel,
  placeholder,
  onSubmit,
  children,
}: NameModalProps) {
  const [name, setName] = useState("");
  const [saving, setSaving] = useState(false);

  function close() {
    setName("");
    onClose();
  }

  function submit() {
    const trimmed = name.trim();
    if (!trimmed) return;
    setSaving(true);
    onSubmit(trimmed)
      .then(close, () => {}) // Keep what was typed. The reason is already shown as a notification.
      .finally(() => setSaving(false));
  }

  return (
    <Modal opened={opened} onClose={close} title={title}>
      <form
        onSubmit={(event) => {
          event.preventDefault();
          submit();
        }}
      >
        <Stack>
          <TextInput
            label="Name"
            placeholder={placeholder}
            value={name}
            onChange={(event) => setName(event.currentTarget.value)}
            data-autofocus
            required
          />
          {children}
          <FormActions>
            <Button variant="default" onClick={close}>
              Cancel
            </Button>
            <Button type="submit" loading={saving} disabled={!name.trim()}>
              {submitLabel}
            </Button>
          </FormActions>
        </Stack>
      </form>
    </Modal>
  );
}
