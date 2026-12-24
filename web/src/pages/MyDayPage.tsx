import {
  Alert,
  Button,
  Group,
  Loader,
  Modal,
  Paper,
  Skeleton,
  Stack,
  Text,
  TextInput,
  Title,
} from "@mantine/core";
import { useDebouncedValue, useDisclosure } from "@mantine/hooks";
import { IconPlus, IconSearch, IconSun } from "@tabler/icons-react";
import { useQueryClient } from "@tanstack/react-query";
import { isClosedCategory, type MyDay, type Task } from "@workhub/shared";
import dayjs from "dayjs";
import { useState } from "react";
import { useMyDay, useOrderMyDay } from "../api/myDay";
import { useTasks, useUpdateTask } from "../api/tasks";
import { NewTaskButton } from "../components/tasks/NewTask";
import { SelectableTasks } from "../components/tasks/SelectableTasks";
import { SortableRows } from "../components/tasks/SortableRows";
import { TaskRow } from "../components/tasks/TaskRow";
import listClasses from "../components/tasks/TaskList.module.css";
import { taskLabel } from "../lib/format";

/**
 * My day: the tasks planned for today, picked by hand and kept in an order of their own, apart
 * from the Tasks page's. A task stays until it's done or cancelled, or taken off, so what wasn't
 * finished yesterday is still here today. A task finished today stays, greyed, until the day is
 * over. It has nothing to do with due dates.
 */
export function MyDayPage() {
  const myDay = useMyDay();
  const orderMyDay = useOrderMyDay();
  const queryClient = useQueryClient();
  const [adding, adder] = useDisclosure(false);

  // Dragged, the rows show the new order at once, and it's saved; the page reloads after either way.
  function move(open: Task[], ids: number[]) {
    queryClient.setQueryData<MyDay>(["my-day"], (current) =>
      current
        ? {
            ...current,
            items: [
              ...open,
              ...current.items.filter((task) => isClosedCategory(task.statusCategory)),
            ],
          }
        : current,
    );
    orderMyDay.mutate(ids, {
      onError: () => void queryClient.invalidateQueries({ queryKey: ["my-day"] }),
    });
  }

  const header = (today: string | null) => (
    <Group justify="space-between" align="flex-end">
      <div>
        <Title order={2}>My day</Title>
        {today && (
          <Text c="dimmed" size="sm">
            {dayjs(today).format("dddd D MMMM")}
          </Text>
        )}
      </div>
      <Group gap="xs">
        <Button
          variant="default"
          size="sm"
          leftSection={<IconSun size={16} />}
          onClick={adder.open}
        >
          Add tasks
        </Button>
        {/* A task made here starts on My day. */}
        <NewTaskButton defaults={{ myDay: true }} />
      </Group>
    </Group>
  );

  if (myDay.isPending) {
    return (
      <Stack>
        {header(null)}
        {[1, 2, 3].map((n) => (
          <Skeleton key={n} h={64} radius="md" />
        ))}
      </Stack>
    );
  }
  if (myDay.isError) {
    return (
      <Stack>
        {header(null)}
        <Alert color="red" title="Couldn't load My day">
          {myDay.error.message}
        </Alert>
      </Stack>
    );
  }

  const { today, items } = myDay.data;
  const open = items.filter((task) => !isClosedCategory(task.statusCategory));
  const finished = items.filter((task) => isClosedCategory(task.statusCategory));
  const rowProps = () => ({ myDayToday: today });

  return (
    <Stack>
      {header(today)}

      {items.length === 0 ? (
        <Text c="dimmed" size="sm" py="md">
          Nothing planned for today. Put a task here with the sun button on it, or use Add tasks.
        </Text>
      ) : (
        <SelectableTasks tasks={items}>
          <Text size="sm" c="dimmed">
            {finished.length} of {items.length} finished
            {open.length > 0 && " · drag a task to put your day in order"}
          </Text>

          {open.length > 0 && (
            <Paper
              withBorder
              radius="md"
              className={listClasses.rows}
              style={{ overflow: "hidden", opacity: myDay.isPlaceholderData ? 0.6 : 1 }}
            >
              <SortableRows tasks={open} rowProps={rowProps} onMove={move} free />
            </Paper>
          )}

          {finished.length > 0 && (
            <Stack gap={6}>
              <Text fw={700} size="lg">
                Finished today
              </Text>
              <Paper
                withBorder
                radius="md"
                className={listClasses.rows}
                style={{ overflow: "hidden" }}
              >
                {finished.map((task) => (
                  <TaskRow key={task.id} task={task} {...rowProps()} />
                ))}
              </Paper>
            </Stack>
          )}
        </SelectableTasks>
      )}

      <AddTasksModal opened={adding} onClose={adder.close} />
    </Stack>
  );
}

/**
 * Picks open tasks that aren't on My day yet and puts them there: a search over all open tasks.
 * It stays open to add several.
 */
function AddTasksModal({ opened, onClose }: { opened: boolean; onClose: () => void }) {
  const [search, setSearch] = useState("");
  const [query] = useDebouncedValue(search.trim(), 250);
  const updateTask = useUpdateTask();
  // More than are shown, as the ones already on My day are left out.
  const tasks = useTasks({
    view: "open",
    q: query || undefined,
    includeSubtasks: "true",
    limit: 60,
  });
  const candidates = (tasks.data?.items ?? []).filter((task) => task.myDaySince === null);

  return (
    <Modal opened={opened} onClose={onClose} title="Add tasks to My day" size="lg">
      <Stack gap="sm">
        <TextInput
          placeholder="Search open tasks"
          leftSection={<IconSearch size={16} />}
          value={search}
          onChange={(event) => setSearch(event.currentTarget.value)}
          data-autofocus
        />
        {tasks.isPending ? (
          <Loader size="sm" mx="auto" />
        ) : candidates.length === 0 ? (
          <Text c="dimmed" size="sm">
            {query
              ? "No open task matches that, or it's on My day already."
              : "Nothing left to add."}
          </Text>
        ) : (
          <Stack gap={4} mah={420} style={{ overflowY: "auto" }}>
            {candidates.slice(0, 30).map((task) => (
              <Group key={task.id} justify="space-between" wrap="nowrap" gap="sm">
                <div style={{ minWidth: 0 }}>
                  <Text size="sm" fw={500} lineClamp={1}>
                    {taskLabel(task.id, task.title)}
                  </Text>
                  {(task.clientName || task.projectName) && (
                    <Text size="xs" c="dimmed" truncate>
                      {[task.clientName, task.projectName].filter(Boolean).join(" · ")}
                    </Text>
                  )}
                </div>
                <Button
                  size="compact-sm"
                  variant="light"
                  leftSection={<IconPlus size={14} />}
                  loading={updateTask.isPending && updateTask.variables?.id === task.id}
                  onClick={() => updateTask.mutate({ id: task.id, myDay: true })}
                  aria-label={`Add #${task.id} to My day`}
                >
                  Add
                </Button>
              </Group>
            ))}
          </Stack>
        )}
      </Stack>
    </Modal>
  );
}
