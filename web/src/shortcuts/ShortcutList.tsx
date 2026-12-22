import { Anchor, Group, Modal, SimpleGrid, Stack, Text } from "@mantine/core";
import { Link } from "react-router";
import { SHORTCUT_ACTIONS, SHORTCUT_GROUPS } from "./actions";
import { useBindings } from "./bindings";
import { ShortcutKeys } from "./ShortcutKeys";

/** The pop-up with every shortcut and its keys (Shift+/). */
export function ShortcutList({ opened, onClose }: { opened: boolean; onClose: () => void }) {
  const bindings = useBindings();
  // The first group gets a column to itself; the others are stacked beside it.
  const columns = [SHORTCUT_GROUPS.slice(0, 1), SHORTCUT_GROUPS.slice(1)];

  return (
    <Modal opened={opened} onClose={onClose} title="Keyboard shortcuts" size="xl">
      <SimpleGrid cols={{ base: 1, sm: 2 }} spacing="xl">
        {columns.map((column, index) => (
          <Stack key={index} gap="xl">
            {column.map((group) => (
              <Stack key={group.title} gap={8}>
                <Text fw={700} size="sm">
                  {group.title}
                </Text>
                {group.actions.map((id) => (
                  <Line key={id} label={SHORTCUT_ACTIONS[id].label} keys={bindings[id]} />
                ))}
                {group.fixed?.map((fixed) => (
                  <Line key={fixed.keys} label={fixed.label} keys={fixed.keys} />
                ))}
              </Stack>
            ))}
          </Stack>
        ))}
      </SimpleGrid>
      <Anchor
        component={Link}
        to="/settings?tab=app"
        onClick={onClose}
        size="sm"
        mt="lg"
        display="block"
      >
        Change them in Settings
      </Anchor>
    </Modal>
  );
}

function Line({ label, keys }: { label: string; keys: string | null }) {
  return (
    <Group justify="space-between" wrap="nowrap" gap="sm">
      <Text size="sm">{label}</Text>
      {keys ? (
        <ShortcutKeys keys={keys} />
      ) : (
        <Text size="sm" c="dimmed">
          Off
        </Text>
      )}
    </Group>
  );
}
