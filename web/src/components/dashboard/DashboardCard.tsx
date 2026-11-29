import { ActionIcon, Box, Card, Group, Text, Title, Tooltip } from "@mantine/core";
import { IconChartBar, IconTable } from "@tabler/icons-react";
import { useState, type ReactNode } from "react";

interface DashboardCardProps {
  title: string;
  description?: ReactNode;
  /** Shown under the title, e.g. the chart's legend. Hidden while the table is shown. */
  legend?: ReactNode;
  /**
   * The chart's numbers as a table. When given, a button switches between the two, so every
   * number can be read without hovering, and by screen readers.
   */
  table?: ReactNode;
  /** Shown at the top right, e.g. a link to the full list. */
  action?: ReactNode;
  children: ReactNode;
}

/** A card on the dashboard: a title, a short description, then a chart or a list. */
export function DashboardCard({
  title,
  description,
  legend,
  table,
  action,
  children,
}: DashboardCardProps) {
  const [showTable, setShowTable] = useState(false);
  const switchLabel = showTable ? "Show as chart" : "Show as table";

  return (
    <Card withBorder padding="md" h="100%">
      <Group justify="space-between" align="flex-start" wrap="nowrap" gap="xs">
        <div>
          <Title order={4}>{title}</Title>
          {description && (
            <Text size="sm" c="dimmed" mt={2}>
              {description}
            </Text>
          )}
        </div>
        <Group gap={4} wrap="nowrap" style={{ flexShrink: 0 }}>
          {action}
          {table && (
            <Tooltip label={switchLabel}>
              <ActionIcon
                variant="subtle"
                color="gray"
                onClick={() => setShowTable((shown) => !shown)}
                aria-label={switchLabel}
              >
                {showTable ? <IconChartBar size={18} /> : <IconTable size={18} />}
              </ActionIcon>
            </Tooltip>
          )}
        </Group>
      </Group>
      {legend && !showTable && <Box mt="sm">{legend}</Box>}
      <Box mt="md">{showTable ? table : children}</Box>
    </Card>
  );
}
