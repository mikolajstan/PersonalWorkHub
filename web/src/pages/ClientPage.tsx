import {
  Alert,
  Anchor,
  Breadcrumbs,
  Button,
  ColorSwatch,
  Grid,
  Group,
  SegmentedControl,
  Select,
  Skeleton,
  Stack,
  Text,
  Title,
} from "@mantine/core";
import { IconTrash } from "@tabler/icons-react";
import type { TaskView } from "@workhub/shared";
import { useState } from "react";
import { Link, useParams } from "react-router";
import { useClient, useSetClientDeleted, useUpdateClient } from "../api/clients";
import { useGroups } from "../api/groups";
import { PassportCard } from "../components/clients/PassportCard";
import { ProjectsCard } from "../components/clients/ProjectsCard";
import { DeletedNotice } from "../components/DeletedNotice";
import { EditableText } from "../components/EditableText";
import { NewTaskButton } from "../components/tasks/NewTask";
import { QuickAddTask } from "../components/tasks/QuickAddTask";
import { TaskList } from "../components/tasks/TaskList";
import { colorCss } from "../lib/colors";

export function ClientPage() {
  const clientId = Number(useParams().id);
  const client = useClient(clientId);
  const groups = useGroups({ includeDeleted: true });
  const updateClient = useUpdateClient();
  const setDeleted = useSetClientDeleted();
  const [view, setView] = useState<TaskView>("open");

  if (client.isError) {
    return (
      <Alert color="red" title="Couldn't load this client">
        {client.error.message}
      </Alert>
    );
  }
  if (!client.data) return <Skeleton h={300} radius="md" />;

  const c = client.data;
  const deleted = Boolean(c.deletedAt);
  const currentGroup = groups.data?.find((g) => g.id === c.groupId);
  const groupOptions = (groups.data ?? [])
    .filter((g) => !g.deletedAt || g.id === c.groupId)
    .map((g) => ({ value: String(g.id), label: g.deletedAt ? `${g.name} (deleted)` : g.name }));

  return (
    <Stack maw={1200}>
      <Breadcrumbs>
        <Anchor component={Link} to="/clients" size="sm">
          Clients
        </Anchor>
        <span>{c.name}</span>
      </Breadcrumbs>

      <Group justify="space-between" align="flex-start">
        <Stack gap={4} style={{ flex: 1, minWidth: 220 }}>
          {c.builtIn ? (
            // A group's own client is named after the group, and stays in it.
            <>
              <Title order={2} lh={1.3} py={2}>
                {c.name}
              </Title>
              <Text size="sm" c="dimmed">
                The {currentGroup?.name ?? ""} group's own client, for work for the group itself.
                It's named after the group: rename the group in{" "}
                <Anchor component={Link} to="/settings" size="sm">
                  Settings
                </Anchor>
                .
              </Text>
            </>
          ) : (
            <>
              <EditableText
                value={c.name}
                onSave={(name) => updateClient.mutateAsync({ id: c.id, name })}
                fontSize="var(--mantine-h2-font-size)"
                aria-label="Client name"
              />
              <Select
                w={220}
                size="xs"
                placeholder="No group"
                // The group's colour dot, as on the Clients page.
                leftSection={
                  <ColorSwatch size={10} color={colorCss(currentGroup?.color ?? "gray")} />
                }
                data={groupOptions}
                value={c.groupId ? String(c.groupId) : null}
                onChange={(value) =>
                  updateClient.mutate({ id: c.id, groupId: value ? Number(value) : null })
                }
                clearable
                aria-label="Group"
              />
            </>
          )}
        </Stack>
        {!deleted && (
          <Button
            variant="default"
            color="red"
            leftSection={<IconTrash size={16} />}
            onClick={() => setDeleted.mutate({ id: c.id, deleted: true })}
          >
            Delete client
          </Button>
        )}
      </Group>

      {deleted && (
        <DeletedNotice
          what="client"
          onRestore={() => setDeleted.mutate({ id: c.id, deleted: false })}
        />
      )}

      <Grid gap="lg">
        <Grid.Col span={{ base: 12, md: 7 }}>
          <Stack>
            <Group justify="space-between">
              <Group gap="sm">
                <Title order={4}>Tasks</Title>
                {!deleted && <NewTaskButton size="xs" defaults={{ clientId: c.id }} />}
              </Group>
              <SegmentedControl
                size="xs"
                data={[
                  { value: "open", label: "Open" },
                  { value: "closed", label: "Done" },
                  { value: "all", label: "All" },
                ]}
                value={view}
                onChange={(value) => setView(value as TaskView)}
              />
            </Group>
            {!deleted && (
              <QuickAddTask
                defaults={{ clientId: c.id }}
                placeholder={`Add a task for ${c.name}…`}
              />
            )}
            <TaskList query={{ clientId: c.id, view }} hideClient emptyText="No tasks here." />
          </Stack>
        </Grid.Col>
        <Grid.Col span={{ base: 12, md: 5 }}>
          <Stack>
            <PassportCard
              passport={c}
              onSave={(passport) => updateClient.mutateAsync({ id: c.id, ...passport })}
              emptyHint="Nothing here yet. Add the domain, how to work with this client, and details like hosting or contacts."
            />
            <ProjectsCard clientId={c.id} disabled={deleted} />
          </Stack>
        </Grid.Col>
      </Grid>
    </Stack>
  );
}
