import { Box, Group, Text } from "@mantine/core";

export interface LegendItem {
  key: string | number;
  label: string;
  /** The colour of the series' bars. The name itself stays in the normal text colour. */
  color: string;
  /** A number to show after the name, like the series' total. */
  value?: number;
}

/** Names the colours of a chart: a small square of each colour, then its name. */
export function Legend({ items }: { items: LegendItem[] }) {
  return (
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
  );
}
