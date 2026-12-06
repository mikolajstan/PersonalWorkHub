import { Button, Group, Text } from "@mantine/core";
import { notifications } from "@mantine/notifications";

/** A notification saying something was deleted, with a button to undo it. */
export function notifyDeleted(what: string, undo: () => void) {
  const id = notifications.show({
    message: (
      <Group justify="space-between" wrap="nowrap">
        <Text size="sm">{what} was deleted.</Text>
        <Button
          size="compact-sm"
          variant="subtle"
          style={{ flexShrink: 0 }}
          onClick={() => {
            undo();
            notifications.hide(id);
          }}
        >
          Undo
        </Button>
      </Group>
    ),
  });
}
