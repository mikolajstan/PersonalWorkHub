import { Anchor, Group, Modal, SimpleGrid, Stack, Text } from "@mantine/core";
import { Link } from "react-router";
import { SHORTCUT_ACTIONS, SHORTCUT_GROUPS } from "./actions";
import { useBindings } from "./bindings";
import { KeyChip, ShortcutKeys } from "./ShortcutKeys";

/** The pop-up with every shortcut and its keys (Shift+/). */
export function ShortcutList({ opened, onClose }: { opened: boolean; onClose: () => void }) {
  const bindings = useBindings();
  // An action that has no keys and never had any has nothing to show.
  const groups = SHORTCUT_GROUPS.map((group) => ({
    ...group,
    actions: group.actions.filter((id) => bindings[id] ?? SHORTCUT_ACTIONS[id].keys),
  })).filter((group) => group.actions.length > 0 || group.fixed);
  // What's about tasks in one column, the rest beside it: about as long as each other.
  const columns = [
    groups.filter((group) => !group.aboutTasks),
    groups.filter((group) => group.aboutTasks),
  ];

  return (
    <Modal opened={opened} onClose={onClose} title="Keyboard shortcuts" size="xl">
      <SimpleGrid cols={{ base: 1, sm: 2 }} spacing="xl">
        {columns.map((column, index) => (
          <Stack key={index} gap="xl">
            {column.map((group) => (
              <Stack key={group.title} gap={8}>
                <div>
                  <Text fw={700} size="sm">
                    {group.title}
                  </Text>
                  {group.note && (
                    <Text size="xs" c="dimmed">
                      {group.note}
                    </Text>
                  )}
                </div>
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
      {keys ? <ShortcutKeys keys={keys} /> : <KeyChip state="none">Off</KeyChip>}
    </Group>
  );
}
