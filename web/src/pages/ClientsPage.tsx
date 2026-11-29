import {
  Badge,
  Button,
  Card,
  ColorSwatch,
  Group,
  SimpleGrid,
  Skeleton,
  Stack,
  Switch,
  Text,
  Title,
} from "@mantine/core";
import { IconPlus } from "@tabler/icons-react";
import type { Client } from "@workhub/shared";
import { useState } from "react";
import { Link } from "react-router";
import { useClients } from "../api/clients";
import { useGroups } from "../api/groups";
import { NewClientModal } from "../components/clients/NewClientModal";

export function ClientsPage() {
  const [showDeleted, setShowDeleted] = useState(false);
  const [creating, setCreating] = useState(false);
  const clients = useClients({ includeDeleted: showDeleted });
  const groups = useGroups();

  if (!clients.data || !groups.data) {
    return <Skeleton h={200} radius="md" />;
  }

  // One section per group, in the groups' order. Clients without a group, or whose group was
  // deleted, go into a last "No group" section.
  const activeGroupIds = new Set(groups.data.map((g) => g.id));
  const ungrouped = clients.data.filter(
    (c) => c.groupId === null || !activeGroupIds.has(c.groupId),
  );

  return (
    <Stack maw={1100}>
      <Group justify="space-between">
        <Title order={2}>Clients</Title>
        <Group>
          <Switch
            label="Show deleted"
            checked={showDeleted}
            onChange={(event) => setShowDeleted(event.currentTarget.checked)}
          />
          <Button leftSection={<IconPlus size={16} />} onClick={() => setCreating(true)}>
            New client
          </Button>
        </Group>
      </Group>

      {groups.data.map((group) => (
        <ClientSection
          key={group.id}
          title={group.name}
          color={group.color}
          clients={clients.data.filter((c) => c.groupId === group.id)}
        />
      ))}
      {ungrouped.length > 0 && <ClientSection title="No group" color="gray" clients={ungrouped} />}

      <NewClientModal opened={creating} onClose={() => setCreating(false)} />
    </Stack>
  );
}

function ClientSection({
  title,
  color,
  clients,
}: {
  title: string;
  color: string;
  clients: Client[];
}) {
  return (
    <Stack gap="xs">
      <Group gap="xs">
        <ColorSwatch color={`var(--mantine-color-${color}-filled)`} size={12} />
        <Title order={4}>{title}</Title>
        <Text c="dimmed" size="sm">
          {clients.length}
        </Text>
      </Group>
      {clients.length === 0 ? (
        <Text size="sm" c="dimmed">
          No clients in this group yet.
        </Text>
      ) : (
        <SimpleGrid cols={{ base: 1, sm: 2, lg: 3 }} spacing="sm">
          {clients.map((client) => (
            <Card
              key={client.id}
              component={Link}
              to={`/clients/${client.id}`}
              withBorder
              padding="sm"
              style={{ opacity: client.deletedAt ? 0.6 : 1 }}
            >
              <Group justify="space-between" wrap="nowrap">
                <Text fw={600} truncate>
                  {client.name}
                </Text>
                {client.deletedAt && (
                  <Badge size="xs" color="gray">
                    Deleted
                  </Badge>
                )}
              </Group>
              <Text size="xs" c="dimmed" truncate>
                {client.domain ?? "No domain"}
              </Text>
              <Text size="xs" mt={6}>
                {client.openTaskCount} open {client.openTaskCount === 1 ? "task" : "tasks"} ·{" "}
                {client.projectCount} {client.projectCount === 1 ? "project" : "projects"}
              </Text>
            </Card>
          ))}
        </SimpleGrid>
      )}
    </Stack>
  );
}
