import { Button, Card, Group, Text, Title } from "@mantine/core";
import { IconHistory } from "@tabler/icons-react";
import { Link } from "react-router";

/**
 * The way to the change log (#67). It's a page of its own, as the list is long: here it's only
 * a button, so Settings stays short.
 */
export function ChangeLogCard() {
  return (
    <Card withBorder padding="md">
      <Group justify="space-between" wrap="wrap" gap="sm">
        <div style={{ flex: 1, minWidth: 260 }}>
          <Title order={4}>Change log</Title>
          <Text size="sm" c="dimmed" mt={4}>
            Every change to a task, newest first, with who made it: you in the app, an agent, or
            another program. Filter it by day, type and who made it.
          </Text>
        </div>
        <Button
          component={Link}
          to="/settings/changes"
          size="xs"
          variant="default"
          leftSection={<IconHistory size={14} />}
        >
          Open the change log
        </Button>
      </Group>
    </Card>
  );
}
