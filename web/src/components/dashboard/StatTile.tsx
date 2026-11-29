import { Card, Text } from "@mantine/core";
import type { ReactNode } from "react";
import { Link } from "react-router";
import classes from "./dashboard.module.css";

interface StatTileProps {
  label: string;
  value: number;
  /** The list of tasks behind the number, opened when the tile is clicked. */
  to: string;
  /** A short line under the number. */
  note?: ReactNode;
}

/** One number in big type, with what it counts. Clicking it opens those tasks. */
export function StatTile({ label, value, to, note }: StatTileProps) {
  return (
    <Card withBorder padding="md" component={Link} to={to} className={classes.tile}>
      <Text size="sm" c="dimmed">
        {label}
      </Text>
      <Text fz={32} fw={600} lh={1.15} mt={2}>
        {value.toLocaleString()}
      </Text>
      {note && (
        // A <div>, not Text's usual <p>, because the note can hold an icon and its own blocks.
        <Text component="div" size="xs" c="dimmed" mt={4}>
          {note}
        </Text>
      )}
    </Card>
  );
}
