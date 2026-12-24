import { Button, Input, Modal, Stack, Text, TextInput } from "@mantine/core";
import {
  builtInClientName,
  nextGroupColor,
  type Color,
  type Group as ClientGroup,
} from "@workhub/shared";
import { useState } from "react";
import { useCreateGroup, useGroups } from "../../api/groups";
import { groupColorWarning } from "../../lib/colors";
import { ColorChooser } from "../ColorChooser";
import { useGroupsLookingLike } from "../dashboard/chartColors";
import { FormActions } from "../Buttons";

interface NewGroupModalProps {
  opened: boolean;
  onClose: () => void;
  /** Called with the new group once it's saved, e.g. to pick it in the New client form. */
  onCreated?: (group: ClientGroup) => void;
  /** When it opens over another modal: its id in the surrounding Modal.Stack. */
  stackId?: string;
}

/**
 * Asks for a new group's name and colour. The colour starts on the one the server would pick:
 * the first of the usual order that no group has yet. Renaming, reordering and deleting groups
 * stay in Settings.
 */
export function NewGroupModal({ opened, onClose, onCreated, stackId }: NewGroupModalProps) {
  const groups = useGroups();
  const createGroup = useCreateGroup();
  const lookingLike = useGroupsLookingLike(groups.data ?? []);
  const [name, setName] = useState("");
  // null until you pick one: then the suggested colour is used.
  const [picked, setPicked] = useState<Color | null>(null);
  const color = picked ?? nextGroupColor((groups.data ?? []).map((group) => group.color));
  const trimmed = name.trim();

  function close() {
    setName("");
    setPicked(null);
    onClose();
  }

  function submit() {
    if (!trimmed) return;
    createGroup.mutate(
      { name: trimmed, color },
      {
        onSuccess: (group) => {
          close();
          onCreated?.(group);
        },
      },
    );
  }

  return (
    <Modal opened={opened} onClose={close} title="New group" stackId={stackId}>
      <form
        onSubmit={(event) => {
          event.preventDefault(); // stay on the page; the app sends the data itself
          submit();
        }}
      >
        <Stack>
          <TextInput
            label="Name"
            description="Where the work comes from, e.g. another agency you work for."
            placeholder="Agency X"
            value={name}
            onChange={(event) => setName(event.currentTarget.value)}
            data-autofocus
            required
          />
          <Input.Wrapper
            label="Colour"
            description="Used for the group everywhere, including the dashboard's charts."
          >
            <Stack mt={6}>
              <ColorChooser
                value={color}
                onChange={setPicked}
                warn={(candidate) => groupColorWarning(lookingLike(candidate))}
              />
            </Stack>
          </Input.Wrapper>
          {trimmed && (
            <Text size="sm" c="dimmed">
              It comes with its own client, {builtInClientName(trimmed)}, for work for the group
              itself.
            </Text>
          )}
          <FormActions>
            <Button variant="default" onClick={close}>
              Cancel
            </Button>
            <Button type="submit" loading={createGroup.isPending} disabled={!trimmed}>
              Create group
            </Button>
          </FormActions>
        </Stack>
      </form>
    </Modal>
  );
}
