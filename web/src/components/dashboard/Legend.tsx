import { Anchor, Box, Group, Text } from "@mantine/core";
import { IconAlertTriangle } from "@tabler/icons-react";
import { findLookAlikes } from "@workhub/shared";
import { Link } from "react-router";
import { lookAlikeSentence } from "../../lib/colors";

export interface LegendItem {
  key: string | number;
  label: string;
  /** The colour of the series' bars. The name itself stays in the normal text colour. */
  color: string;
  /** A number to show after the name, like the series' total. */
  value?: number;
}

/**
 * Names the colours of a chart: a small square of each colour, then its name. When two colours
 * are hard to tell apart, a line under it says which, with a link to change them in Settings.
 */
export function Legend({ items }: { items: LegendItem[] }) {
  const lookAlikes = findLookAlikes(items);

  return (
    <>
      <Group gap="md" style={{ rowGap: 4 }}>
        {items.map((item) => (
          <Group key={item.key} gap={6} wrap="nowrap">
            <Box w={10} h={10} bg={item.color} style={{ borderRadius: 2, flexShrink: 0 }} />
            <Text size="xs">{item.label}</Text>
            {item.value !== undefined && (
              <Text size="xs" c="dimmed">
                {item.value}
              </Text>
            )}
          </Group>
        ))}
      </Group>
      {lookAlikes.length > 0 && (
        <Group gap={6} wrap="nowrap" mt={6} align="flex-start">
          <IconAlertTriangle
            size={14}
            color="var(--mantine-color-yellow-filled)"
            style={{ flexShrink: 0, marginTop: 2 }}
          />
          <Text size="xs" c="dimmed">
            In this chart, {lookAlikeSentence(lookAlikes.map(([a, b]) => [a.label, b.label]))}.{" "}
            <Anchor component={Link} to="/settings" size="xs">
              Change a colour in Settings
            </Anchor>
          </Text>
        </Group>
      )}
    </>
  );
}
