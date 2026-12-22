import { ActionIcon, Box, Button, Card, Group, Stack, Text, Title, Tooltip } from "@mantine/core";
import { IconArrowBackUp, IconX } from "@tabler/icons-react";
import { useEffect, useState } from "react";
import {
  SHORTCUT_ACTIONS,
  SHORTCUT_GROUPS,
  SHORTCUT_IDS,
  type ShortcutId,
} from "../../shortcuts/actions";
import { defaultKeys, resetAllBindings, setBinding, useBindings } from "../../shortcuts/bindings";
import { comboKey, comboParts, eventCombo, IS_MAC } from "../../shortcuts/keys";
import { ShortcutKeys } from "../../shortcuts/ShortcutKeys";
import { HelpTip } from "../HelpTip";

/** Keys that already have a job, with or without modifiers. */
const TAKEN_KEYS = ["Enter", "Escape", "Tab", "Space"];

/** What an action without keys says: it never had any, or they were switched off. */
const without = (id: ShortcutId) => (defaultKeys(id) === null ? "Not set" : "Off");

const spoken = (id: ShortcutId, keys: string | null) =>
  keys ? comboParts(keys).join(" ") : without(id).toLowerCase();

/** Settings > App: what each keyboard shortcut is, and changing it. Kept in this browser. */
export function ShortcutsCard() {
  const bindings = useBindings();
  const [recording, setRecording] = useState<ShortcutId | null>(null);
  /** Why the last keys were refused, shown under their row. */
  const [refused, setRefused] = useState<{ id: ShortcutId; why: string } | null>(null);
  const changed = SHORTCUT_IDS.some((id) => bindings[id] !== defaultKeys(id));

  /** Gives the action these keys, unless another one has them. */
  function assign(id: ShortcutId, keys: string) {
    const other = SHORTCUT_IDS.find((action) => action !== id && bindings[action] === keys);
    if (other) {
      setRefused({
        id,
        why: `${comboParts(keys).join("+")} is already used by "${SHORTCUT_ACTIONS[other].label}".`,
      });
    } else {
      setRefused(null);
      setBinding(id, keys);
    }
  }

  // While recording, the keys go nowhere else: caught before anything in the app hears them.
  useEffect(() => {
    if (!recording) return;
    function record(event: KeyboardEvent) {
      event.preventDefault();
      event.stopImmediatePropagation();
      const keys = eventCombo(event);
      if (!keys || event.repeat) return;
      setRecording(null);
      if (keys === "Escape") return;
      if (TAKEN_KEYS.includes(comboKey(keys))) {
        setRefused({ id: recording!, why: `${comboKey(keys)} already has a job.` });
        return;
      }
      assign(recording!, keys);
    }
    window.addEventListener("keydown", record, true);
    return () => window.removeEventListener("keydown", record, true);
  });

  return (
    <Card withBorder padding="md" data-testid="shortcuts-card">
      <Group gap={4}>
        <Title order={4}>Keyboard shortcuts</Title>
        <HelpTip>
          Some combinations, such as {comboParts("Mod+T").join("+")} and{" "}
          {comboParts("Mod+W").join("+")}, belong to the browser and never reach the app.
          {!IS_MAC && " Outside a Mac, browsers keep Ctrl+Shift+T for themselves too."}
        </HelpTip>
      </Group>
      <Text size="sm" c="dimmed" mt={4} mb="sm">
        The keys in this browser. Another computer keeps its own.
      </Text>

      <Stack gap="md" maw={640}>
        {SHORTCUT_GROUPS.map((group) => (
          <Stack key={group.title} gap={6}>
            <Text fw={600} size="sm">
              {group.title}
            </Text>
            {group.actions.map((id) => {
              const { label } = SHORTCUT_ACTIONS[id];
              const standard = defaultKeys(id);
              const keys = bindings[id];
              return (
                <div key={id}>
                  <Group justify="space-between" wrap="nowrap" gap="sm">
                    <Text size="sm">{label}</Text>
                    <Group gap={4} wrap="nowrap" style={{ flexShrink: 0 }}>
                      <Button
                        variant={recording === id ? "light" : "default"}
                        size="compact-md"
                        aria-label={
                          recording === id
                            ? `Press the new keys for ${label}`
                            : `Change the keys for ${label}, now ${spoken(id, keys)}`
                        }
                        onClick={(event) => {
                          // Safari doesn't focus a clicked button, and leaving it cancels.
                          event.currentTarget.focus();
                          setRefused(null);
                          setRecording(id);
                        }}
                        onBlur={() => setRecording(null)}
                      >
                        {recording === id ? (
                          "Press the new keys…"
                        ) : keys ? (
                          <ShortcutKeys keys={keys} />
                        ) : (
                          without(id)
                        )}
                      </Button>
                      {/* Always as wide as both buttons, so the keys line up. */}
                      <Group gap={4} wrap="nowrap" w={60}>
                        {keys !== null && (
                          <Tooltip label="Switch it off">
                            <ActionIcon
                              variant="subtle"
                              color="gray"
                              aria-label={`Switch off the keys for ${label}`}
                              onClick={() => {
                                setRefused(null);
                                setBinding(id, null);
                              }}
                            >
                              <IconX size={16} />
                            </ActionIcon>
                          </Tooltip>
                        )}
                        {/* With no default, that would only switch it off. */}
                        {standard !== null && keys !== standard && (
                          <Tooltip label="Back to the default">
                            <ActionIcon
                              variant="subtle"
                              color="gray"
                              aria-label={`Back to the default keys for ${label}`}
                              onClick={() => assign(id, standard)}
                            >
                              <IconArrowBackUp size={16} />
                            </ActionIcon>
                          </Tooltip>
                        )}
                      </Group>
                    </Group>
                  </Group>
                  {refused?.id === id && (
                    <Text size="xs" c="red" role="alert">
                      {refused.why}
                    </Text>
                  )}
                </div>
              );
            })}
            {group.fixed?.map((fixed) => (
              <Group key={fixed.keys} justify="space-between" wrap="nowrap" gap="sm">
                <Text size="sm">{fixed.label}</Text>
                <Box pr={64} style={{ flexShrink: 0 }}>
                  <ShortcutKeys keys={fixed.keys} />
                </Box>
              </Group>
            ))}
          </Stack>
        ))}
      </Stack>

      {changed && (
        <Button
          variant="default"
          size="xs"
          mt="md"
          w="fit-content"
          onClick={() => {
            setRefused(null);
            resetAllBindings();
          }}
        >
          Reset all
        </Button>
      )}
    </Card>
  );
}
