import { Select, SimpleGrid } from "@mantine/core";
import { useClients, useProjects } from "../../api/clients";

interface ClientProjectPickerProps {
  clientId: number | null;
  clientName: string | null;
  projectId: number | null;
  projectName: string | null;
  onChange: (changes: { clientId?: number | null; projectId?: number | null }) => void;
}

/**
 * Two dropdowns: client, then project. Picking a project fills in its client (the API does
 * that); picking another client clears the project, since it belonged to the old client.
 */
export function ClientProjectPicker(props: ClientProjectPickerProps) {
  const clients = useClients();
  const projects = useProjects();

  const clientOptions = (clients.data ?? []).map((c) => ({ value: String(c.id), label: c.name }));
  // A client that has been deleted isn't offered any more, but the task still shows it.
  if (props.clientId && !clientOptions.some((o) => o.value === String(props.clientId))) {
    clientOptions.push({ value: String(props.clientId), label: `${props.clientName} (deleted)` });
  }

  const clientNames = new Map((clients.data ?? []).map((c) => [c.id, c.name]));
  const projectOptions = (projects.data ?? [])
    .filter((p) => props.clientId === null || p.clientId === props.clientId)
    .map((p) => ({
      value: String(p.id),
      // Without a client chosen, say whose project it is.
      label: props.clientId === null ? `${clientNames.get(p.clientId) ?? "?"} · ${p.name}` : p.name,
    }));
  if (props.projectId && !projectOptions.some((o) => o.value === String(props.projectId))) {
    projectOptions.push({
      value: String(props.projectId),
      label: `${props.projectName} (deleted)`,
    });
  }

  return (
    // Side by side, or one under the other on a phone, where client names need the room.
    <SimpleGrid cols={{ base: 1, xs: 2 }}>
      <Select
        label="Client"
        placeholder="No client"
        data={clientOptions}
        value={props.clientId ? String(props.clientId) : null}
        onChange={(value) => {
          const clientId = value ? Number(value) : null;
          if (clientId !== props.clientId) props.onChange({ clientId, projectId: null });
        }}
        searchable
        clearable
      />
      <Select
        label="Project"
        placeholder="No project"
        data={projectOptions}
        value={props.projectId ? String(props.projectId) : null}
        onChange={(value) => props.onChange({ projectId: value ? Number(value) : null })}
        searchable
        clearable
        nothingFoundMessage="No projects"
      />
    </SimpleGrid>
  );
}
