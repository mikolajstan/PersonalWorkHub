import { Box, Stack, Text, UnstyledButton } from "@mantine/core";
import type { ReactNode } from "react";
import { Link } from "react-router";
import { ChartTooltip } from "./ChartTooltip";
import classes from "./dashboard.module.css";

export interface BarListItem {
  key: string | number;
  /** The name on the left, e.g. a client's name. */
  label: ReactNode;
  value: number;
  /** The bar's colour. */
  color: string;
  /** More about the row, shown on hover and keyboard focus. */
  details: ReactNode;
  /** What a screen reader says for the row, e.g. "Acme, Netivo: 5 open tasks". */
  description: string;
  /** Makes the row a link, e.g. to the client's page. */
  to?: string;
}

/**
 * Horizontal bars, one per row, with the name on the left and the number at the end of the bar.
 * All bars start from the same line, so their lengths compare at a glance. The longest bar is
 * `max` (by default the biggest value), so bars keep their length when rows are hidden.
 */
export function BarList({ items, max }: { items: BarListItem[]; max?: number }) {
  const top = Math.max(1, max ?? Math.max(0, ...items.map((item) => item.value)));

  return (
    <Stack gap={2}>
      {items.map((item) => {
        const row = (
          <Box
            display="grid"
            py={5}
            px={6}
            style={{ gridTemplateColumns: "minmax(0, 2fr) minmax(0, 3fr)", gap: 10 }}
          >
            <Text size="sm" truncate>
              {item.label}
            </Text>
            <Box style={{ display: "flex", alignItems: "center", gap: 6 }}>
              <Box
                h={14}
                bg={item.color}
                style={{
                  // The bar takes its share of the space left after the number. It starts square
                  // on the shared line and has a rounded end where the value is.
                  width: `calc((100% - 2.5rem) * ${item.value / top})`,
                  minWidth: item.value > 0 ? 2 : 0,
                  borderRadius: "0 4px 4px 0",
                  flexShrink: 0,
                }}
              />
              <Text size="sm" fw={600} style={{ fontVariantNumeric: "tabular-nums" }}>
                {item.value}
              </Text>
            </Box>
          </Box>
        );

        return (
          <ChartTooltip key={item.key} label={item.details} position="top-start">
            {item.to ? (
              <UnstyledButton
                component={Link}
                to={item.to}
                className={classes.target}
                aria-label={item.description}
              >
                {row}
              </UnstyledButton>
            ) : (
              <Box
                tabIndex={0}
                role="img"
                className={`${classes.target} mantine-focus-auto`}
                aria-label={item.description}
              >
                {row}
              </Box>
            )}
          </ChartTooltip>
        );
      })}
    </Stack>
  );
}
