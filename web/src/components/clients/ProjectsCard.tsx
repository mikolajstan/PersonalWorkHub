import { Anchor, Badge, Card, Group, Stack, Switch, Text, TextInput, Title } from "@mantine/core";
import { IconPlus } from "@tabler/icons-react";
import { useState } from "react";
import { Link } from "react-router";
import { useCreateProject, useProjects } from "../../api/clients";

/** A client's projects, with a box to add one. */
export function ProjectsCard({ clientId, disabled }: { clientId: number; disabled: boolean }) {
  const [showDeleted, setShowDeleted] = useState(false);
  const projects = useProjects({ clientId, includeDeleted: showDeleted });
  const createProject = useCreateProject();
  const [name, setName] = useState("");

  function add() {
    if (name.trim()) {
      createProject.mutate({ clientId, name: name.trim() }, { onSuccess: () => setName("") });
    }
  }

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
          <TextInput
            mt={4}
            size="xs"
            placeholder="Add a project and press Enter"
            leftSection={<IconPlus size={14} />}
            value={name}
            onChange={(event) => setName(event.currentTarget.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter") add();
            }}
            aria-label="New project name"
          />
        )}
      </Stack>
    </Card>
  );
}
