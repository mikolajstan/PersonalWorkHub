import { Button, Group, InputBase, Popover, Stack } from "@mantine/core";
import { IconCalendar } from "@tabler/icons-react";
import dayjs from "dayjs";
import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import classes from "./DateReel.module.css";

/** Height of one line of a reel, in pixels; the CSS uses the same. */
const ROW = 32;
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

interface DateReelProps {
  /** The date as YYYY-MM-DD. */
  value: string;
  onChange: (value: string) => void;
  label?: string;
  /** The latest date that can be picked, as YYYY-MM-DD (e.g. today for time already spent). */
  maxDate?: string;
  /** How many years back the year reel goes. */
  yearsBack?: number;
  size?: "xs" | "sm";
  w?: number | string;
}

/**
 * A date field that opens three reels, day, month and year, turned by scrolling, dragging or
 * clicking a line, like the date wheels on an iPhone. The field shows the date as DD-MM-YYYY.
 * Today and Yesterday are a click away under the reels.
 */
export function DateReel({
  value,
  onChange,
  label,
  maxDate,
  yearsBack = 5,
  size = "xs",
  w,
}: DateReelProps) {
  const [opened, setOpened] = useState(false);
  const date = dayjs(value);
  const max = maxDate ? dayjs(maxDate) : null;
  const thisYear = dayjs().year();
  const years = Array.from({ length: yearsBack + 1 }, (_, i) => thisYear - yearsBack + i);
  const days = Array.from({ length: date.daysInMonth() }, (_, i) => i + 1);

  // Escape closes the reels and leaves the field, wherever in them the focus is. It's kept from
  // the task panel, which only hears the next one.
  const escape = {
    "data-mantine-stop-propagation": true,
    onKeyDown: (event: KeyboardEvent<HTMLElement>) => {
      if (event.key !== "Escape") return;
      event.preventDefault();
      setOpened(false);
      (document.activeElement as HTMLElement | null)?.blur();
    },
  };

  /** Sets one part of the date, keeping the day within the month and the date within max. */
  function set(part: { year?: number; month?: number; day?: number }) {
    const year = part.year ?? date.year();
    const month = part.month ?? date.month();
    const first = dayjs(new Date(year, month, 1));
    const day = Math.min(part.day ?? date.date(), first.daysInMonth());
    let next = first.date(day);
    if (max && next.isAfter(max, "day")) next = max;
    onChange(next.format("YYYY-MM-DD"));
  }

  return (
    <Popover opened={opened} onChange={setOpened} position="bottom-start" shadow="md" width={290}>
      <Popover.Target>
        <InputBase
          component="button"
          type="button"
          size={size}
          label={label}
          w={w}
          leftSection={<IconCalendar size={14} />}
          onClick={(event) => {
            // Safari doesn't focus a clicked button, and without the focus Escape isn't heard here.
            event.currentTarget.focus();
            setOpened((now) => !now);
          }}
          aria-haspopup="dialog"
          aria-expanded={opened}
          {...escape}
        >
          {date.format("DD-MM-YYYY")}
        </InputBase>
      </Popover.Target>
      {/* It takes the focus from a click on its empty parts, which would otherwise leave it. */}
      <Popover.Dropdown p="xs" className="workhub-solid-dropdown" tabIndex={-1} {...escape}>
        <Stack gap="xs">
          <div className={classes.reels}>
            <div className={classes.band} aria-hidden />
            <Reel
              label="Day"
              items={days.map((d) => String(d).padStart(2, "0"))}
              index={date.date() - 1}
              onChange={(i) => set({ day: i + 1 })}
            />
            <Reel
              label="Month"
              items={MONTHS}
              index={date.month()}
              onChange={(i) => set({ month: i })}
            />
            <Reel
              label="Year"
              items={years.map(String)}
              index={Math.max(0, years.indexOf(date.year()))}
              onChange={(i) => set({ year: years[i] })}
            />
          </div>
          <Group gap="xs" grow>
            <Button
              size="compact-xs"
              variant="default"
              onClick={() => onChange(dayjs().subtract(1, "day").format("YYYY-MM-DD"))}
              data-mantine-stop-propagation
            >
              Yesterday
            </Button>
            <Button
              size="compact-xs"
              variant="default"
              onClick={() => onChange(dayjs().format("YYYY-MM-DD"))}
              data-mantine-stop-propagation
            >
              Today
            </Button>
            <Button
              data-mantine-stop-propagation
              size="compact-xs"
              onClick={() => setOpened(false)}
            >
              Done
            </Button>
          </Group>
        </Stack>
      </Popover.Dropdown>
    </Popover>
  );
}

/**
 * One reel: a column that scrolls a line at a time (CSS scroll snapping); the line in the middle
 * band is the chosen one. It follows `index` when it changes from outside (e.g. Today).
 */
function Reel({
  label,
  items,
  index,
  onChange,
}: {
  label: string;
  items: string[];
  index: number;
  onChange: (index: number) => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const settling = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  // Show the chosen line in the middle, also when the value changes from outside.
  useEffect(() => {
    const element = ref.current;
    if (element && Math.round(element.scrollTop / ROW) !== index) {
      element.scrollTo({ top: index * ROW });
    }
  }, [index]);
  useEffect(() => () => clearTimeout(settling.current), []);

  // Once the scrolling stops, the line in the band is the new value.
  function onScroll() {
    clearTimeout(settling.current);
    settling.current = setTimeout(() => {
      const element = ref.current;
      if (!element) return;
      const next = Math.min(items.length - 1, Math.max(0, Math.round(element.scrollTop / ROW)));
      if (next !== index) onChange(next);
    }, 120);
  }

  return (
    <div
      ref={ref}
      className={classes.reel}
      onScroll={onScroll}
      role="listbox"
      aria-label={label}
      tabIndex={0}
      data-mantine-stop-propagation
      onKeyDown={(event) => {
        if (event.key === "ArrowDown" && index < items.length - 1) {
          event.preventDefault();
          onChange(index + 1);
        }
        if (event.key === "ArrowUp" && index > 0) {
          event.preventDefault();
          onChange(index - 1);
        }
      }}
    >
      {items.map((item, i) => (
        <div
          key={item}
          className={classes.item}
          role="option"
          aria-selected={i === index}
          data-selected={i === index || undefined}
          onClick={() => ref.current?.scrollTo({ top: i * ROW, behavior: "smooth" })}
        >
          {item}
        </div>
      ))}
    </div>
  );
}
