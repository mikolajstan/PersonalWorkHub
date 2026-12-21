import dayjs from "dayjs";

// The ranges the Review page offers as buttons. Days are this computer's calendar days, and weeks
// start on Monday, like the dashboard's.

export interface ReviewRange {
  from: string;
  to: string;
}

export const REVIEW_PRESETS = [
  "today",
  "yesterday",
  "thisWeek",
  "previousWeek",
  "thisMonth",
  "previousMonth",
] as const;
export type ReviewPreset = (typeof REVIEW_PRESETS)[number];

export const REVIEW_PRESET_LABELS: Record<ReviewPreset, string> = {
  today: "Today",
  yesterday: "Yesterday",
  thisWeek: "This week",
  previousWeek: "Previous week",
  thisMonth: "This month",
  previousMonth: "Previous month",
};

const DAY = "YYYY-MM-DD";

/** The Monday of the week a day is in. */
const mondayOf = (day: dayjs.Dayjs) => day.subtract((day.day() + 6) % 7, "day");

/**
 * The days a preset stands for. This week and this month end today, not on their last day, so the
 * page doesn't list days that haven't come yet.
 */
export function presetRange(preset: ReviewPreset, today = dayjs()): ReviewRange {
  const day = today.startOf("day");
  const range = (from: dayjs.Dayjs, to: dayjs.Dayjs) => ({
    from: from.format(DAY),
    to: to.format(DAY),
  });
  switch (preset) {
    case "today":
      return range(day, day);
    case "yesterday":
      return range(day.subtract(1, "day"), day.subtract(1, "day"));
    case "thisWeek":
      return range(mondayOf(day), day);
    case "previousWeek": {
      const monday = mondayOf(day).subtract(7, "day");
      return range(monday, monday.add(6, "day"));
    }
    case "thisMonth":
      return range(day.startOf("month"), day);
    case "previousMonth": {
      const month = day.subtract(1, "month");
      return range(month.startOf("month"), month.endOf("month"));
    }
  }
}

/** The preset that gives exactly these days, if one does. */
export function presetOf(range: ReviewRange, today = dayjs()): ReviewPreset | null {
  return (
    REVIEW_PRESETS.find((preset) => {
      const candidate = presetRange(preset, today);
      return candidate.from === range.from && candidate.to === range.to;
    }) ?? null
  );
}

/** "Fri 18 Dec 2026", or "Fri 18 – Sun 20 Dec 2026" for a range. */
export function rangeLabel({ from, to }: ReviewRange): string {
  const start = dayjs(from);
  const end = dayjs(to);
  if (from === to) return end.format("ddd D MMM YYYY");
  if (start.isSame(end, "month"))
    return `${start.format("ddd D")} – ${end.format("ddd D MMM YYYY")}`;
  if (start.isSame(end, "year"))
    return `${start.format("ddd D MMM")} – ${end.format("ddd D MMM YYYY")}`;
  return `${start.format("ddd D MMM YYYY")} – ${end.format("ddd D MMM YYYY")}`;
}
