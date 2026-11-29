import { Tooltip, type TooltipProps } from "@mantine/core";

/**
 * A tooltip that looks like a small card, for the numbers behind a bar. It opens on hover and on
 * keyboard focus. A touch screen has no hover: a chart that needs it there opens the tooltip on a
 * tap itself, with the `opened` prop.
 */
export function ChartTooltip(props: TooltipProps) {
  return (
    <Tooltip
      multiline
      events={{ hover: true, focus: true, touch: false }}
      transitionProps={{ duration: 0 }}
      styles={{
        tooltip: {
          background: "var(--mantine-color-body)",
          color: "var(--mantine-color-text)",
          border: "1px solid var(--mantine-color-default-border)",
          boxShadow: "var(--mantine-shadow-md)",
          padding: "8px 10px",
        },
      }}
      {...props}
    />
  );
}
