import {
  Alert,
  Anchor,
  Badge,
  Breadcrumbs,
  Card,
  Group,
  Pagination,
  Select,
  Skeleton,
  Stack,
  Table,
  Text,
  Title,
  Tooltip,
} from "@mantine/core";
import { DatePickerInput, type DatesRangeValue } from "@mantine/dates";
import { IconDeviceDesktop, IconRobot, IconTerminal2 } from "@tabler/icons-react";
import {
  madeBy,
  TASK_EVENT_KIND_KEYS,
  TASK_EVENT_KINDS,
  TASK_EVENT_MADE_BY,
  taskEventKind,
  type TaskActivity,
  type TaskEventKind,
  type TaskEventMadeBy,
} from "@workhub/shared";
import dayjs from "dayjs";
import { useMemo } from "react";
import { Link, useSearchParams } from "react-router";
import { useTaskActivity } from "../api/tasks";
import { useDescribeTaskEvent } from "../components/tasks/TaskHistory";
import { useOpenTask } from "../components/tasks/useOpenTask";
import { formatDateTime, fromNow, todayDate } from "../lib/format";
import { useDraft } from "../lib/useDraft";

const PER_PAGE = ["25", "50", "100", "200"];
const DEFAULT_PER_PAGE = 50;

const MADE_BY_LABELS: Record<TaskEventMadeBy, string> = {
  app: "The app",
  agent: "An agent",
  other: "Something else",
};

/** Each kind's badge colour in the Type column. */
const KIND_COLORS: Record<TaskEventKind, string> = {
  created: "green",
  status: "blue",
  fields: "gray",
  tags: "grape",
  subtasks: "cyan",
  notes: "yellow",
  checklist: "teal",
  time: "orange",
};

/**
 * The change log (#67): every change to a task, newest first, a page at a time, filtered by
 * day, kind of change and who made it. The filters are in the address, so a reload keeps them.
 * Clicking a task opens it in the side panel.
 */
export function ChangeLogPage() {
  const [params, setParams] = useSearchParams();
  const from = params.get("from");
  const to = params.get("to");
  const kind = TASK_EVENT_KIND_KEYS.find((key) => key === params.get("kind"));
  const by = TASK_EVENT_MADE_BY.find((key) => key === params.get("by"));
  const perPage = PER_PAGE.includes(params.get("perPage") ?? "")
    ? Number(params.get("perPage"))
    : DEFAULT_PER_PAGE;
  const page = Math.max(1, Number(params.get("page")) || 1);
  // The days picked so far: the first day of a range stays here until the last is picked.
  const [range, setRange] = useDraft(useMemo((): DatesRangeValue => [from, to], [from, to]));

  // Days are this computer's days: from the start of the first to the start of the day after
  // the last.
  const activity = useTaskActivity({
    limit: perPage,
    offset: (page - 1) * perPage,
    since: from ? dayjs(from).startOf("day").toISOString() : undefined,
    until: to ? dayjs(to).add(1, "day").startOf("day").toISOString() : undefined,
    kind,
    madeBy: by,
  });
  const describe = useDescribeTaskEvent();
  const { openTask } = useOpenTask();
  const total = activity.data?.total ?? 0;
  const pages = Math.max(1, Math.ceil(total / perPage));

  /** Changes filters, keeping the rest of the address (an open task), and goes back to page 1. */
  function setFilters(changes: Record<string, string | null>) {
    setParams(
      (current) => {
        const next = new URLSearchParams(current);
        for (const [key, value] of Object.entries({ ...changes, page: changes.page ?? null })) {
          if (value) next.set(key, value);
          else next.delete(key);
        }
        return next;
      },
      { replace: true },
    );
  }

  return (
    <Stack maw={1200}>
      <Breadcrumbs>
        <Anchor component={Link} to="/settings?tab=app" size="sm">
          Settings
        </Anchor>
        <span>Change log</span>
      </Breadcrumbs>
      <div>
        <Title order={2}>Change log</Title>
        <Text size="sm" c="dimmed" mt={4}>
          Every change to a task, newest first, and who made it. Each task&apos;s panel has its own
          under History, and the server log gets the same lines.
        </Text>
      </div>

      <Group gap="sm" align="flex-end" wrap="wrap">
        <DatePickerInput
          type="range"
          allowSingleDateInRange
          label="Days"
          placeholder="Any day"
          valueFormat="D MMM YYYY"
          clearable
          maxDate={todayDate()}
          w={260}
          value={range}
          onChange={(value) => {
            setRange(value);
            // The list changes once the last day is picked too, or the days are cleared.
            const [first, last] = value;
            if (!first || last) setFilters({ from: first, to: last });
          }}
        />
        <Select
          label="Type"
          placeholder="All types"
          clearable
          w={170}
          data={TASK_EVENT_KIND_KEYS.map((key) => ({
            value: key,
            label: TASK_EVENT_KINDS[key].label,
          }))}
          value={kind ?? null}
          onChange={(value) => setFilters({ kind: value })}
        />
        <Select
          label="Made by"
          placeholder="Anyone"
          clearable
          w={170}
          data={TASK_EVENT_MADE_BY.map((key) => ({ value: key, label: MADE_BY_LABELS[key] }))}
          value={by ?? null}
          onChange={(value) => setFilters({ by: value })}
        />
        <Select
          label="Per page"
          w={110}
          data={PER_PAGE}
          value={String(perPage)}
          allowDeselect={false}
          onChange={(value) =>
            setFilters({ perPage: value === String(DEFAULT_PER_PAGE) ? null : value })
          }
        />
      </Group>

      <Card withBorder padding="md">
        {activity.isError ? (
          <Alert color="red" title="Couldn't load the changes">
            {activity.error.message}
          </Alert>
        ) : !activity.data ? (
          <Skeleton h={300} />
        ) : activity.data.items.length === 0 ? (
          <Text size="sm" c="dimmed">
            {from || to || kind || by ? "No changes match these filters." : "No changes yet."}
          </Text>
        ) : (
          <Table verticalSpacing={6} highlightOnHover>
            <Table.Thead>
              <Table.Tr>
                <Table.Th visibleFrom="sm" w={160}>
                  When
                </Table.Th>
                <Table.Th w="28%">Task</Table.Th>
                <Table.Th visibleFrom="md" w={100}>
                  Type
                </Table.Th>
                <Table.Th>Change</Table.Th>
                <Table.Th visibleFrom="sm" w={210}>
                  Made by
                </Table.Th>
              </Table.Tr>
            </Table.Thead>
            <Table.Tbody style={{ opacity: activity.isPlaceholderData ? 0.6 : 1 }}>
              {activity.data.items.map((item) => (
                <ChangeRow
                  key={item.id}
                  item={item}
                  change={describe(item)}
                  onOpen={() => openTask(item.taskId)}
                />
              ))}
            </Table.Tbody>
          </Table>
        )}
      </Card>

      {activity.data && total > 0 && (
        <Group justify="space-between">
          <Text size="sm" c="dimmed">
            {total === 1 ? "1 change" : `${total} changes`}
            {pages > 1 && `, ${(page - 1) * perPage + 1}–${Math.min(page * perPage, total)} shown`}
          </Text>
          {pages > 1 && (
            <Pagination
              total={pages}
              value={Math.min(page, pages)}
              onChange={(value) => setFilters({ page: value === 1 ? null : String(value) })}
              size="sm"
            />
          )}
        </Group>
      )}
    </Stack>
  );
}

function ChangeRow({
  item,
  change,
  onOpen,
}: {
  item: TaskActivity;
  change: string;
  onOpen: () => void;
}) {
  const kind = taskEventKind(item.type);
  const when = (
    <Text size="xs" c="dimmed" title={fromNow(item.createdAt)} style={{ whiteSpace: "nowrap" }}>
      {formatDateTime(item.createdAt)}
    </Text>
  );
  return (
    <Table.Tr>
      <Table.Td visibleFrom="sm">{when}</Table.Td>
      <Table.Td>
        <Anchor
          component="button"
          size="sm"
          ta="left"
          onClick={onOpen}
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
      <Table.Td visibleFrom="md">
        <Badge size="sm" variant="light" color={KIND_COLORS[kind]}>
          {TASK_EVENT_KINDS[kind].label}
        </Badge>
      </Table.Td>
      <Table.Td>
        <Text size="sm" style={{ overflowWrap: "anywhere" }}>
          {change}
        </Text>
        {/* On a phone the time and who made it go under the change, as there's no room. */}
        <Group hiddenFrom="sm" gap="xs" mt={2}>
          {when}
          <Sender sender={item.sender} />
        </Group>
      </Table.Td>
      <Table.Td visibleFrom="sm">
        <Sender sender={item.sender} />
      </Table.Td>
    </Table.Tr>
  );
}

/** Who made a change: the app, an agent by the name it gave, or another program. */
function Sender({ sender }: { sender: string | null }) {
  if (!sender) {
    return (
      <Tooltip label="Made by the server itself, or before the app recorded who made changes">
        <Text size="xs" c="dimmed">
          Not recorded
        </Text>
      </Tooltip>
    );
  }
  const by = madeBy(sender);
  const Icon = by === "app" ? IconDeviceDesktop : by === "agent" ? IconRobot : IconTerminal2;
  return (
    <Group gap={6} wrap="nowrap">
      <Icon size={14} stroke={1.6} style={{ flexShrink: 0 }} />
      <Text
        size="xs"
        c={by === "agent" ? "violet" : undefined}
        style={{ overflowWrap: "anywhere" }}
      >
        {by === "app" ? "The app" : sender}
      </Text>
    </Group>
  );
}
