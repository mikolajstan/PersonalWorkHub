import {
  Alert,
  Anchor,
  Button,
  Card,
  Center,
  Skeleton,
  Stack,
  Table,
  Text,
  Title,
} from "@mantine/core";
import type { TaskActivity } from "@workhub/shared";
import { useTaskActivity } from "../../api/tasks";
import { formatDateTime, fromNow } from "../../lib/format";
import { useDescribeTaskEvent } from "../tasks/TaskHistory";
import { useOpenTask } from "../tasks/useOpenTask";

/**
 * The latest changes to all tasks, newest first: the same entries as each task's history, and
 * the same lines as the server log. Clicking a task opens it in the side panel.
 */
export function RecentChangesCard() {
  const activity = useTaskActivity();
  const describe = useDescribeTaskEvent();
  const { openTask } = useOpenTask();
  const items = activity.data?.pages.flatMap((page) => page.items) ?? [];
  const total = activity.data?.pages[0]?.total ?? 0;

  const when = (item: TaskActivity) => (
    <Text size="xs" c="dimmed" title={fromNow(item.createdAt)} style={{ whiteSpace: "nowrap" }}>
      {formatDateTime(item.createdAt)}
    </Text>
  );

  return (
    <Card withBorder padding="md">
      <Title order={4}>Recent changes</Title>
      <Text size="sm" c="dimmed" mt={4} mb="sm">
        Every change to a task, newest first. Each task&apos;s panel has its own under History, and
        the server log gets the same lines.
      </Text>

      {activity.isError ? (
        <Alert color="red" title="Couldn't load the changes">
          {activity.error.message}
        </Alert>
      ) : !activity.data ? (
        <Skeleton h={200} />
      ) : items.length === 0 ? (
        <Text size="sm" c="dimmed">
          No changes yet.
        </Text>
      ) : (
        <Stack gap="sm">
          <Table verticalSpacing={6} highlightOnHover>
            <Table.Thead>
              <Table.Tr>
                <Table.Th visibleFrom="sm" w={170}>
                  When
                </Table.Th>
                <Table.Th w="35%">Task</Table.Th>
                <Table.Th>Change</Table.Th>
              </Table.Tr>
            </Table.Thead>
            <Table.Tbody>
              {items.map((item) => (
                <Table.Tr key={item.id}>
                  <Table.Td visibleFrom="sm">{when(item)}</Table.Td>
                  <Table.Td>
                    <Anchor
                      component="button"
                      size="sm"
                      ta="left"
                      onClick={() => openTask(item.taskId)}
                      style={{ overflowWrap: "anywhere" }}
                    >
                      <Text span c="dimmed" size="sm">
                        #{item.taskId} –
                      </Text>{" "}
                      {item.taskTitle}
                    </Anchor>
                    {item.parentTitle && (
                      <Text size="xs" c="dimmed" lineClamp={1}>
                        Subtask of {item.parentTitle}
                      </Text>
                    )}
                  </Table.Td>
                  <Table.Td>
                    <Text size="sm" style={{ overflowWrap: "anywhere" }}>
                      {describe(item)}
                    </Text>
                    {/* On a phone the time goes under the change, as there's no room for a column. */}
                    <Stack hiddenFrom="sm" gap={0}>
                      {when(item)}
                    </Stack>
                  </Table.Td>
                </Table.Tr>
              ))}
            </Table.Tbody>
          </Table>
          <Center>
            {activity.hasNextPage ? (
              <Button
                variant="default"
                size="xs"
                loading={activity.isFetchingNextPage}
                onClick={() => void activity.fetchNextPage()}
              >
                Show older changes
              </Button>
            ) : (
              <Text size="xs" c="dimmed">
                {total === 1 ? "That's the only change." : `That's all ${total} changes.`}
              </Text>
            )}
          </Center>
        </Stack>
      )}
    </Card>
  );
}
