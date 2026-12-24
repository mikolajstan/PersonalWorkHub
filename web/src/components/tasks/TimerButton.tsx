import { ActionIcon, Button, Group, Popover, TextInput, Tooltip } from "@mantine/core";
import { IconPlayerPlayFilled, IconPlayerStopFilled } from "@tabler/icons-react";
import { isClosedCategory, secondsBetween, type Task } from "@workhub/shared";
import { useState } from "react";
import { useStartTimer, useStopTimer } from "../../api/tasks";
import { formatClock } from "../../lib/format";
import { useNow } from "../../lib/useNow";
import { KEEP_PANEL_ON_ESCAPE } from "./keepPanel";
import classes from "./TaskList.module.css";

/**
 * Starts and stops a task's timer (#86). Running, it shows the time so far; stopping asks what was
 * done, for the entry's note (optional: left empty, the note given at the start stays). A closed
 * task's timer can't be started. In a list row the start button shows when the pointer is over the
 * row; in the task panel (`large`) it's a full button.
 */
export function TimerButton({ task, large = false }: { task: Task; large?: boolean }) {
  const startTimer = useStartTimer();
  const running = task.timerStartedAt !== null;

  if (running) return <StopButton task={task} large={large} />;
  if (isClosedCategory(task.statusCategory)) return null;

  return large ? (
    <Button
      data-shortcut="timer"
      variant="light"
      size="xs"
      leftSection={<IconPlayerPlayFilled size={14} />}
      loading={startTimer.isPending}
      onClick={() => startTimer.mutate(task.id)}
    >
      Start timer
    </Button>
  ) : (
    <Tooltip label="Start the timer" openDelay={400}>
      <ActionIcon
        data-shortcut="timer"
        variant="subtle"
        color="gray"
        size="sm"
        className={`${classes.glow} ${classes.showOnHover}`}
        loading={startTimer.isPending}
        onClick={() => startTimer.mutate(task.id)}
        aria-label={`Start the timer of #${task.id}`}
      >
        <IconPlayerPlayFilled size={14} />
      </ActionIcon>
    </Tooltip>
  );
}

function StopButton({ task, large }: { task: Task; large: boolean }) {
  const stopTimer = useStopTimer();
  const now = useNow(1000);
  const [opened, setOpened] = useState(false);
  const [note, setNote] = useState("");
  const elapsed = secondsBetween(task.timerStartedAt!, now.toISOString());

  function stop() {
    const trimmed = note.trim();
    stopTimer.mutate(
      { taskId: task.id, note: trimmed || undefined },
      {
        onSuccess: () => {
          setOpened(false);
          setNote("");
        },
      },
    );
  }

  return (
    <Popover
      opened={opened}
      onChange={setOpened}
      position="bottom-end"
      withArrow
      shadow="md"
      trapFocus
    >
      <Popover.Target>
        <Button
          data-shortcut="timer"
          variant="light"
          color="green"
          size={large ? "xs" : "compact-xs"}
          leftSection={<IconPlayerStopFilled size={large ? 14 : 12} />}
          onClick={() => setOpened((open) => !open)}
          aria-label={`Stop the timer of #${task.id}, running for ${formatClock(elapsed)}`}
          styles={{ label: { fontVariantNumeric: "tabular-nums" } }}
        >
          {large ? `Stop · ${formatClock(elapsed)}` : formatClock(elapsed)}
        </Button>
      </Popover.Target>
      <Popover.Dropdown>
        <Group gap="xs" wrap="nowrap" align="flex-end">
          <TextInput
            size="xs"
            w={260}
            label="What did you do?"
            placeholder="Optional"
            value={note}
            maxLength={500}
            data-autofocus
            onChange={(event) => setNote(event.currentTarget.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter") stop();
            }}
            {...KEEP_PANEL_ON_ESCAPE}
          />
          <Button size="xs" color="green" loading={stopTimer.isPending} onClick={stop}>
            Stop
          </Button>
        </Group>
      </Popover.Dropdown>
    </Popover>
  );
}
