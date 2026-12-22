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
import { Link, useNavigate, useParams } from "react-router";
import {
  useClient,
  useDeleteClientPermanently,
  useSetClientDeleted,
  useUpdateClient,
} from "../api/clients";
import { useGroups } from "../api/groups";
import { queryClient } from "../api/queryClient";
import { PassportCard } from "../components/clients/PassportCard";
import { ProjectsCard } from "../components/clients/ProjectsCard";
import { useCardFold, useNarrowPage } from "../components/clients/useNarrowPage";
import { ConfirmModal } from "../components/ConfirmModal";
import { DeletedNotice } from "../components/DeletedNotice";
import { EditableText } from "../components/EditableText";
import { NewTaskButton } from "../components/tasks/NewTask";
import { TaskList } from "../components/tasks/TaskList";
import { colorCss } from "../lib/colors";

export function ClientPage() {
  const clientId = Number(useParams().id);
  const client = useClient(clientId);
  const groups = useGroups({ includeDeleted: true });
  const updateClient = useUpdateClient();
  const setDeleted = useSetClientDeleted();
  const deletePermanently = useDeleteClientPermanently();
  const navigate = useNavigate();
  const [view, setView] = useState<TaskView>("open");
  const page = useNarrowPage();
  const passportFold = useCardFold("passport");
  const projectsFold = useCardFold("projects");
  // Which question is open: delete it (it can be restored), or delete it permanently (#91).
  const [asking, setAsking] = useState<"delete" | "purge" | null>(null);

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
    <Stack>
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
            onClick={() => setAsking("delete")}
          >
            Delete client
          </Button>
        )}
      </Group>

      {deleted && (
        <DeletedNotice
          what="client"
          onRestore={() => setDeleted.mutate({ id: c.id, deleted: false })}
          // A group's own client goes with its group, so it stays.
          onDeletePermanently={c.builtIn ? undefined : () => setAsking("purge")}
        />
      )}

      <ConfirmModal
        opened={asking === "delete"}
        onClose={() => setAsking(null)}
        title="Delete this client?"
        confirmLabel="Delete client"
        cancelLabel="Keep it"
        loading={setDeleted.isPending}
        onConfirm={
          () =>
            setDeleted
              .mutateAsync({ id: c.id, deleted: true })
              .then(() => setAsking(null))
              .catch(() => {}) // the mutation already showed what went wrong
        }
      >
        <Text size="sm">
          “{c.name}” will be hidden from lists, with its projects. Its tasks keep it. You can
          restore it later, from its page or the bell.
        </Text>
      </ConfirmModal>

      <ConfirmModal
        opened={asking === "purge"}
        onClose={() => setAsking(null)}
        title="Delete this client permanently?"
        confirmLabel="Delete permanently"
        cancelLabel="Keep it"
        loading={deletePermanently.isPending}
        onConfirm={
          () =>
            deletePermanently
              .mutateAsync(c.id)
              .then(() => {
                setAsking(null);
                // Leave the page before everything reloads: the client isn't there to load any
                // more.
                navigate("/clients", { replace: true });
                // This page may still be on screen for a moment, so don't ask for the client again:
                // reload everything else. It's forgotten once nothing shows it.
                const isThisClient = (key: readonly unknown[]) =>
                  key[0] === "client" && key[1] === c.id;
                return queryClient.invalidateQueries({
                  predicate: (query) => !isThisClient(query.queryKey),
                });
              })
              .catch(() => {}) // the mutation already showed what went wrong
        }
      >
        <Text size="sm">
          “{c.name}” will be removed for good, with its passport, its projects and all their tasks.
          Its tasks must all be cancelled first. This can't be undone.
        </Text>
        {c.openTaskCount > 0 && (
          <Text size="sm" c="red" mt="xs">
            It still has {c.openTaskCount === 1 ? "an open task" : `${c.openTaskCount} open tasks`}:
            cancel {c.openTaskCount === 1 ? "it" : "them"} first.
          </Text>
        )}
      </ConfirmModal>

      {/* A narrow page has one column, with the cards above the tasks and folded away. */}
      <Grid gap="lg" ref={page.ref}>
        <Grid.Col span={page.narrow ? 12 : { base: 12, md: 7 }} order={page.narrow ? 2 : 1}>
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
                  { value: "done", label: "Done" },
                  { value: "cancelled", label: "Cancelled" },
                  { value: "all", label: "All" },
                ]}
                value={view}
                onChange={(value) => setView(value as TaskView)}
              />
            </Group>
            <TaskList query={{ clientId: c.id, view }} hideClient emptyText="No tasks here." />
          </Stack>
        </Grid.Col>
        <Grid.Col span={page.narrow ? 12 : { base: 12, md: 5 }} order={page.narrow ? 1 : 2}>
          <Stack>
            <PassportCard
              fold={page.narrow ? passportFold : undefined}
              passport={c}
              onSave={(passport) => updateClient.mutateAsync({ id: c.id, ...passport })}
              emptyHint="Nothing here yet. Add the domain, how to work with this client, and details like hosting or contacts."
            />
            <ProjectsCard
              clientId={c.id}
              disabled={deleted}
              fold={page.narrow ? projectsFold : undefined}
            />
          </Stack>
        </Grid.Col>
      </Grid>
    </Stack>
  );
}
