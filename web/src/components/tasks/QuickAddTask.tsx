import { Kbd, TextInput } from "@mantine/core";
import { IconPlus } from "@tabler/icons-react";
import type { TaskCreate } from "@workhub/shared";
import { useState } from "react";
import { useCreateTask } from "../../api/tasks";

interface QuickAddTaskProps {
  /** Filled in on every new task, e.g. the client whose page you're on. */
  defaults?: Omit<TaskCreate, "title">;
  placeholder?: string;
}

/** Type a title and press Enter: the fastest way to capture a task. Details can come later. */
export function QuickAddTask({ defaults, placeholder = "Add a task…" }: QuickAddTaskProps) {
  const [title, setTitle] = useState("");
  const createTask = useCreateTask();

  function submit() {
    const trimmed = title.trim();
    if (!trimmed) return;
    createTask.mutate({ ...defaults, title: trimmed }, { onSuccess: () => setTitle("") });
  }

  return (
    <TextInput
      value={title}
      onChange={(event) => setTitle(event.currentTarget.value)}
      onKeyDown={(event) => {
        if (event.key === "Enter") submit();
      }}
      placeholder={placeholder}
      leftSection={<IconPlus size={16} />}
      rightSection={title ? <Kbd size="xs">Enter</Kbd> : null}
      rightSectionWidth={60}
      disabled={createTask.isPending}
      aria-label="New task title"
    />
  );
}
