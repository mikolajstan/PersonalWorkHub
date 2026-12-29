import { Anchor, Badge, Button, Card, Group, Stack, Switch, Text } from "@mantine/core";
import { IconBrain } from "@tabler/icons-react";
import { useState } from "react";
import { Link } from "react-router";
import { useCreateProject, useProjects } from "../../api/clients";
import { AddButton } from "../Buttons";
import { NameModal } from "../NameModal";
import { useCanSend } from "../tasks/SendToAgent";
import { CardTitle } from "./CardTitle";
import { InitializeProjectModal } from "./InitializeProjectModal";

/** A client's projects, with a button to add one, and one to plan it with an agent first. */
export function ProjectsCard({
  clientId,
  disabled,
  fold,
}: {
  clientId: number;
  disabled: boolean;
  /** Folds the card under its title. Left out, it's always open. */
  fold?: { open: boolean; toggle: () => void };
}) {
  const open = !fold || fold.open;
  const [showDeleted, setShowDeleted] = useState(false);
  const projects = useProjects({ clientId, includeDeleted: showDeleted });
  const createProject = useCreateProject();
  const [adding, setAdding] = useState(false);
  const canSend = useCanSend();
  const [initializing, setInitializing] = useState(false);

  return (
    <Card withBorder padding="md">
      <Group justify="space-between" mb={open ? "xs" : 0}>
        <CardTitle title="Projects" open={open} onToggle={fold?.toggle} />
        {open && (
          <Switch
            size="xs"
            label="Show deleted"
            checked={showDeleted}
            onChange={(event) => setShowDeleted(event.currentTarget.checked)}
          />
        )}
      </Group>
      <Stack gap={6} display={open ? undefined : "none"}>
        {projects.data?.length === 0 && (
          <Text size="sm" c="dimmed">
            No projects yet. Add one per website, or per larger piece of work.
          </Text>
        )}
        {projects.data?.map((project) => (
          <Group key={project.id} justify="space-between" wrap="nowrap">
            <Stack gap={0} style={{ minWidth: 0 }}>
              <Anchor component={Link} to={`/projects/${project.id}`} size="sm" fw={500} truncate>
                {project.name}
              </Anchor>
              {project.domain && (
                <Text size="xs" c="dimmed" truncate>
                  {project.domain}
                </Text>
              )}
            </Stack>
            {project.deletedAt ? (
              <Badge size="xs" color="gray">
                Deleted
              </Badge>
            ) : (
              <Text size="xs" c="dimmed" style={{ flexShrink: 0 }}>
                {project.openTaskCount} open
              </Text>
            )}
          </Group>
        ))}
        {!disabled && (
          <Group justify="space-between" mt={4}>
            <AddButton onClick={() => setAdding(true)}>Add project</AddButton>
            {canSend && (
              <Button
                size="xs"
                leftSection={<IconBrain size={14} />}
                onClick={() => setInitializing(true)}
              >
                Initialize project
              </Button>
            )}
          </Group>
        )}
      </Stack>
      <NameModal
        opened={adding}
        onClose={() => setAdding(false)}
        title="New project"
        submitLabel="Add project"
        placeholder="Shop speed-up"
        onSubmit={(name) => createProject.mutateAsync({ clientId, name })}
      />
      <InitializeProjectModal
        // One per client: what you wrote for one isn't in another's.
        key={clientId}
        clientId={clientId}
        opened={initializing}
        onClose={() => setInitializing(false)}
      />
    </Card>
  );
}
