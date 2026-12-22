import {
  Alert,
  Anchor,
  Breadcrumbs,
  Button,
  Grid,
  Group,
  SegmentedControl,
  Skeleton,
  Stack,
  Title,
} from "@mantine/core";
import { IconTrash } from "@tabler/icons-react";
import type { TaskView } from "@workhub/shared";
import { useState } from "react";
import { Link, useParams } from "react-router";
import { useClient, useProject, useSetProjectDeleted, useUpdateProject } from "../api/clients";
import { PassportCard } from "../components/clients/PassportCard";
import { useCardFold, useNarrowPage } from "../components/clients/useNarrowPage";
import { DeletedNotice } from "../components/DeletedNotice";
import { EditableText } from "../components/EditableText";
import { NewTaskButton } from "../components/tasks/NewTask";
import { TaskList } from "../components/tasks/TaskList";

export function ProjectPage() {
  const projectId = Number(useParams().id);
  const project = useProject(projectId);
  // The client's name is only needed for the breadcrumbs; wait until we know which client it is.
  const client = useClient(project.data?.clientId ?? 0, { enabled: project.data !== undefined });
  const updateProject = useUpdateProject();
  const setDeleted = useSetProjectDeleted();
  const [view, setView] = useState<TaskView>("open");
  const page = useNarrowPage();
  const passportFold = useCardFold("passport");
  const clientPassportFold = useCardFold("clientPassport");

  if (project.isError) {
    return (
      <Alert color="red" title="Couldn't load this project">
        {project.error.message}
      </Alert>
    );
  }
  if (!project.data) return <Skeleton h={300} radius="md" />;

  const p = project.data;
  const deleted = Boolean(p.deletedAt);

  return (
    <Stack>
      <Breadcrumbs>
        <Anchor component={Link} to="/clients" size="sm">
          Clients
        </Anchor>
        <Anchor component={Link} to={`/clients/${p.clientId}`} size="sm">
          {client.data?.name ?? "Client"}
        </Anchor>
        <span>{p.name}</span>
      </Breadcrumbs>

      <Group justify="space-between" align="flex-start">
        <EditableText
          value={p.name}
          onSave={(name) => updateProject.mutateAsync({ id: p.id, name })}
          fontSize="var(--mantine-h2-font-size)"
          style={{ flex: 1, minWidth: 220 }}
          aria-label="Project name"
        />
        {!deleted && (
          <Button
            variant="default"
            color="red"
            leftSection={<IconTrash size={16} />}
            onClick={() => setDeleted.mutate({ id: p.id, deleted: true })}
          >
            Delete project
          </Button>
        )}
      </Group>

      {deleted && (
        <DeletedNotice
          what="project"
          onRestore={() => setDeleted.mutate({ id: p.id, deleted: false })}
        />
      )}

      {/* A narrow page has one column, with the cards above the tasks and folded away. */}
      <Grid gap="lg" ref={page.ref}>
        <Grid.Col span={page.narrow ? 12 : { base: 12, md: 7 }} order={page.narrow ? 2 : 1}>
          <Stack>
            <Group justify="space-between">
              <Group gap="sm">
                <Title order={4}>Tasks</Title>
                {!deleted && <NewTaskButton size="xs" defaults={{ projectId: p.id }} />}
              </Group>
              <SegmentedControl
                size="xs"
                data={[
                  { value: "open", label: "Open" },
                  { value: "done", label: "Done" },
                  { value: "cancelled", label: "Cancelled" },
                  { value: "all", label: "All" },
                ]}
                value={view}
                onChange={(value) => setView(value as TaskView)}
              />
            </Group>
            <TaskList query={{ projectId: p.id, view }} hideClient hideProject />
          </Stack>
        </Grid.Col>
        <Grid.Col span={page.narrow ? 12 : { base: 12, md: 5 }} order={page.narrow ? 1 : 2}>
          <Stack>
            <PassportCard
              fold={page.narrow ? passportFold : undefined}
              passport={p}
              onSave={(passport) => updateProject.mutateAsync({ id: p.id, ...passport })}
              emptyHint="Nothing here yet. Add this project's domain, how to work on it, and details like hosting or the repository."
            />
            {/* A project's passport adds to its client's, so the client's is shown too. */}
            {client.data && (
              <PassportCard
                title="Client passport"
                fold={page.narrow ? clientPassportFold : undefined}
                passport={client.data}
                headerRight={
                  <Anchor component={Link} to={`/clients/${client.data.id}`} size="sm">
                    {client.data.name}
                  </Anchor>
                }
                emptyHint="The client's passport is empty."
              />
            )}
          </Stack>
        </Grid.Col>
      </Grid>
    </Stack>
  );
}
