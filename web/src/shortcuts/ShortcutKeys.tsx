import { Group, Kbd } from "@mantine/core";
import { comboParts } from "./keys";

/** A key combination as one chip per key. */
export function ShortcutKeys({ keys }: { keys: string }) {
  return (
    <Group component="span" gap={4} wrap="nowrap">
      {comboParts(keys).map((part) => (
        <Kbd key={part} style={{ whiteSpace: "nowrap" }}>
          {part}
        </Kbd>
      ))}
    </Group>
  );
}
