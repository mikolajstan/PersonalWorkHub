import { Alert, Button, Group, Text } from "@mantine/core";
import { IconTrashOff } from "@tabler/icons-react";

/** Banner on the page of something marked as deleted, with a way to bring it back. */
export function DeletedNotice({ what, onRestore }: { what: string; onRestore: () => void }) {
  return (
    <Alert color="gray" icon={<IconTrashOff size={18} />}>
      <Group justify="space-between">
        <Text size="sm">
          This {what} is marked as deleted. It's hidden from lists, but nothing was removed.
        </Text>
        <Button size="xs" variant="white" onClick={onRestore}>
          Restore
        </Button>
      </Group>
    </Alert>
  );
}
