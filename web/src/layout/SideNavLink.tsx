import { NavLink, Tooltip } from "@mantine/core";
import type { Icon } from "@tabler/icons-react";
import { Link } from "react-router";
import classes from "./SideNavLink.module.css";

/** A link of the side menu. In the thin menu it's the icon alone, named by a tooltip. */
export function SideNavLink({
  to,
  label,
  icon: ItemIcon,
  active,
  compact,
  onClick,
}: {
  to: string;
  label: string;
  icon: Icon;
  active: boolean;
  compact: boolean;
  onClick: () => void;
}) {
  return (
    <Tooltip label={label} position="right" disabled={!compact}>
      <NavLink
        component={Link}
        to={to}
        label={compact ? undefined : label}
        aria-label={label}
        leftSection={<ItemIcon size={18} stroke={1.6} />}
        active={active}
        onClick={onClick}
        classNames={compact ? { root: classes.compact, section: classes.icon } : undefined}
      />
    </Tooltip>
  );
}
