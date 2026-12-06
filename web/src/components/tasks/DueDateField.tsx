import { DatePickerInput } from "@mantine/dates";
import { IconCalendar } from "@tabler/icons-react";
import { todayDate } from "../../lib/format";
import { usePickerDraft } from "../../lib/usePickerDraft";
import classes from "./date-pickers.module.css";

/**
 * A task's due date. An empty field opens with today selected; nothing is saved until you
 * click a date (see usePickerDraft), so opening it just to look leaves it empty.
 * Past days are greyed but can still be picked, for a task that's already overdue.
 */
export function DueDateField({
  dueDate,
  onChange,
}: {
  dueDate: string | null;
  onChange: (dueDate: string | null) => void;
}) {
  const { pickerProps } = usePickerDraft({ saved: dueDate, suggest: todayDate, onSave: onChange });

  return (
    <DatePickerInput
      label="Due date"
      placeholder="No due date"
      leftSection={<IconCalendar size={16} />}
      valueFormat="D MMM YYYY"
      clearable
      getDayProps={(date) => (date < todayDate() ? { className: classes.pastDay } : {})}
      {...pickerProps}
    />
  );
}
