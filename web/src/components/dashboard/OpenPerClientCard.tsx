import { Button, Table, Text } from "@mantine/core";
import type { DashboardClient, DashboardGroup } from "@workhub/shared";
import { useState } from "react";
import { BarList } from "./BarList";
import { useChartColors } from "./chartColors";
import { DashboardCard } from "./DashboardCard";
import { Legend } from "./Legend";

/** How many clients show before "Show all". */
const FIRST_ROWS = 8;

const tasksWord = (count: number) => (count === 1 ? "open task" : "open tasks");

interface OpenPerClientCardProps {
  clients: DashboardClient[];
  groups: DashboardGroup[];
}

/** Which clients have the most open tasks, as bars coloured by the client's group. */
export function OpenPerClientCard({ clients, groups }: OpenPerClientCardProps) {
  const colors = useChartColors();
  const [showAll, setShowAll] = useState(false);

  const fillOf = (client: DashboardClient) =>
    client.groupId === null ? colors.noGroup : colors.series(client.color);
  const groupName = (client: DashboardClient) =>
    groups.find((group) => group.id === client.groupId)?.name ?? "No group";
  const clientName = (client: DashboardClient) =>
    client.deleted ? `${client.name} (deleted)` : client.name;

  // The legend lists the groups that have a bar, in the groups' order.
  const shownGroups = groups.filter((group) =>
    clients.some((client) => client.groupId === group.id),
  );
  const shown = showAll ? clients : clients.slice(0, FIRST_ROWS);

  return (
    <DashboardCard
      title="Open tasks per client"
      description="Most first. Subtasks don't count. Click a client to open it."
      legend={
        shownGroups.length > 1 && (
          <Legend
            items={shownGroups.map((group) => ({
              key: group.id ?? "none",
              label: group.name,
              color: group.id === null ? colors.noGroup : colors.series(group.color),
            }))}
          />
        )
      }
      table={
        clients.length > 0 && (
          <Table striped fz="sm" style={{ fontVariantNumeric: "tabular-nums" }}>
            <Table.Thead>
              <Table.Tr>
                <Table.Th>Client</Table.Th>
                <Table.Th>Group</Table.Th>
                <Table.Th ta="right">Open tasks</Table.Th>
              </Table.Tr>
            </Table.Thead>
            <Table.Tbody>
              {clients.map((client) => (
                <Table.Tr key={client.clientId ?? "none"}>
                  <Table.Td>{clientName(client)}</Table.Td>
                  <Table.Td>{groupName(client)}</Table.Td>
                  <Table.Td ta="right">{client.count}</Table.Td>
                </Table.Tr>
              ))}
            </Table.Tbody>
          </Table>
        )
      }
    >
      {clients.length === 0 ? (
        <Text size="sm" c="dimmed">
          No open tasks.
        </Text>
      ) : (
        <>
          <BarList
            max={clients[0]?.count}
            items={shown.map((client) => ({
              key: client.clientId ?? "none",
              label: clientName(client),
              value: client.count,
              color: fillOf(client),
              // The name again, in full: a long one is cut short in the list.
              details: (
                <>
                  <Text size="sm" fw={600}>
                    {clientName(client)}
                  </Text>
                  <Text size="sm" c="dimmed">
                    {groupName(client)} · {client.count} {tasksWord(client.count)}
                  </Text>
                </>
              ),
              description: `${clientName(client)}, ${groupName(client)}: ${client.count} ${tasksWord(client.count)}`,
              to: client.clientId === null ? undefined : `/clients/${client.clientId}`,
            }))}
          />
          {clients.length > FIRST_ROWS && (
            <Button
              variant="subtle"
              size="compact-sm"
              mt="xs"
              onClick={() => setShowAll((all) => !all)}
            >
              {showAll ? "Show fewer" : `Show all ${clients.length} clients`}
            </Button>
          )}
        </>
      )}
    </DashboardCard>
  );
}
