import { Anchor, Badge, Button, Card, Group, Stack, Switch, Text, Title } from "@mantine/core";
import { IconPlus } from "@tabler/icons-react";
import { useState } from "react";
import { Link } from "react-router";
import { useCreateProject, useProjects } from "../../api/clients";
import { NameModal } from "../NameModal";

/** A client's projects, with a button to add one. */
export function ProjectsCard({ clientId, disabled }: { clientId: number; disabled: boolean }) {
  const [showDeleted, setShowDeleted] = useState(false);
  const projects = useProjects({ clientId, includeDeleted: showDeleted });
  const createProject = useCreateProject();
  const [adding, setAdding] = useState(false);

  return (
    <Card withBorder padding="md">
      <Group justify="space-between" mb="xs">
        <Title order={4}>Projects</Title>
        <Switch
          size="xs"
          label="Show deleted"
          checked={showDeleted}
          onChange={(event) => setShowDeleted(event.currentTarget.checked)}
        />
      </Group>
      <Stack gap={6}>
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
          <Button
            mt={4}
            size="xs"
            variant="light"
            w="fit-content"
            leftSection={<IconPlus size={14} />}
            onClick={() => setAdding(true)}
          >
            Add project
          </Button>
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
    </Card>
  );
}
