import {
  Anchor,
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
import { IconBuildingCommunity, IconPlus, IconSettings } from "@tabler/icons-react";
import type { Client, Color } from "@workhub/shared";
import { useState } from "react";
import { Link } from "react-router";
import { useClients } from "../api/clients";
import { useGroups } from "../api/groups";
import { NewClientModal } from "../components/clients/NewClientModal";
import { NewGroupModal } from "../components/clients/NewGroupModal";
import { colorCss } from "../lib/colors";

export function ClientsPage() {
  const [showDeleted, setShowDeleted] = useState(false);
  const [creating, setCreating] = useState<"client" | "group" | null>(null);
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
    <Stack>
      <Group justify="space-between">
        <Title order={2}>Clients</Title>
        <Group gap="sm">
          <Switch
            label="Show deleted"
            checked={showDeleted}
            onChange={(event) => setShowDeleted(event.currentTarget.checked)}
          />
          {/* Renaming, reordering and deleting groups is done in Settings. */}
          <Button
            component={Link}
            to="/settings"
            variant="subtle"
            leftSection={<IconSettings size={16} />}
          >
            Manage groups
          </Button>
          <Button
            variant="default"
            leftSection={<IconPlus size={16} />}
            onClick={() => setCreating("group")}
          >
            New group
          </Button>
          <Button leftSection={<IconPlus size={16} />} onClick={() => setCreating("client")}>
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
      {ungrouped.length > 0 && (
        <ClientSection title="No group" color="gray" clients={ungrouped} grouped={false} />
      )}

      <NewClientModal opened={creating === "client"} onClose={() => setCreating(null)} />
      <NewGroupModal opened={creating === "group"} onClose={() => setCreating(null)} />
    </Stack>
  );
}

/**
 * What a client's card says under its name: its domain, or what a built-in client is for. A
 * built-in client shows under No group only when its group was deleted.
 */
function cardSubtitle(client: Client, grouped: boolean) {
  if (client.domain) return client.domain;
  if (!client.builtIn) return "No domain";
  return grouped ? "The group's own client" : "Its group was deleted";
}

function ClientSection({
  title,
  color,
  clients,
  grouped = true,
}: {
  title: string;
  color: Color;
  clients: Client[];
  /** False for the "No group" section. */
  grouped?: boolean;
}) {
  // The group's own client (Netivo (internal)) is mostly empty, so it doesn't take a card: it's a
  // small line under the others. The others follow by name, as the API sorts them.
  const own = clients.filter((client) => client.builtIn);
  const others = clients.filter((client) => !client.builtIn);

  return (
    <Stack gap="xs">
      <Group gap="xs">
        <ColorSwatch color={colorCss(color)} size={14} />
        <Title order={3}>{title}</Title>
        <Text c="dimmed" size="md">
          {others.length}
        </Text>
      </Group>
      {others.length === 0 ? (
        <Text size="sm" c="dimmed">
          No clients in this group yet.
        </Text>
      ) : (
        <SimpleGrid cols={{ base: 1, sm: 2, lg: 3 }} spacing="sm">
          {others.map((client) => (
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
                {cardSubtitle(client, grouped)}
              </Text>
              <Text size="xs" mt={6}>
                {client.openTaskCount} open {client.openTaskCount === 1 ? "task" : "tasks"} ·{" "}
                {client.projectCount} {client.projectCount === 1 ? "project" : "projects"}
              </Text>
            </Card>
          ))}
        </SimpleGrid>
      )}
      {own.map((client) => (
        <Group
          key={client.id}
          gap={6}
          wrap="nowrap"
          style={{ opacity: client.deletedAt ? 0.6 : 1 }}
        >
          <IconBuildingCommunity size={14} color="var(--mantine-color-dimmed)" />
          <Anchor component={Link} to={`/clients/${client.id}`} size="sm" truncate>
            {client.name}
          </Anchor>
          <Text size="xs" c="dimmed" style={{ whiteSpace: "nowrap" }}>
            the group's own client · {client.openTaskCount} open · {client.projectCount}{" "}
            {client.projectCount === 1 ? "project" : "projects"}
          </Text>
          {client.deletedAt && (
            <Badge size="xs" color="gray">
              Deleted
            </Badge>
          )}
        </Group>
      ))}
    </Stack>
  );
}
