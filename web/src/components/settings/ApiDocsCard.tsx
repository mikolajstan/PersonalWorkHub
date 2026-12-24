import { Button, Card, Group, Text, Title } from "@mantine/core";
import { IconApi, IconExternalLink } from "@tabler/icons-react";

/** The way to the API's documentation page. It was in the side menu, which is for everyday pages. */
export function ApiDocsCard() {
  return (
    <Card withBorder padding="md">
      <Group justify="space-between" wrap="wrap" gap="sm">
        <div style={{ flex: 1, minWidth: 260 }}>
          <Title order={4}>API docs</Title>
          <Text size="sm" c="dimmed" mt={4}>
            Every call the app and agents can make, to read and try in the browser.
          </Text>
        </div>
        <Button
          component="a"
          href="/api/docs"
          target="_blank"
          size="xs"
          variant="default"
          leftSection={<IconApi size={14} />}
          rightSection={<IconExternalLink size={14} />}
        >
          Open the API docs
        </Button>
      </Group>
    </Card>
  );
}
