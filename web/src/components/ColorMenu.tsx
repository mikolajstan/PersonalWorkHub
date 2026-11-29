import { ColorSwatch, Group, Menu, UnstyledButton } from "@mantine/core";
import { COLORS, type Color } from "@workhub/shared";

/** A colour dot that opens a small palette to pick another colour. */
export function ColorMenu({ value, onChange }: { value: Color; onChange: (color: Color) => void }) {
  return (
    <Menu position="bottom-start" withinPortal>
      <Menu.Target>
        <UnstyledButton aria-label="Change colour">
          <ColorSwatch color={`var(--mantine-color-${value}-filled)`} size={18} />
        </UnstyledButton>
      </Menu.Target>
      <Menu.Dropdown p="xs">
        <Group gap={6} maw={170}>
          {COLORS.map((color) => (
            <UnstyledButton key={color} onClick={() => onChange(color)} aria-label={color}>
              <ColorSwatch
                color={`var(--mantine-color-${color}-filled)`}
                size={22}
                style={{
                  outline: color === value ? "2px solid var(--mantine-color-text)" : undefined,
                }}
              />
            </UnstyledButton>
          ))}
        </Group>
      </Menu.Dropdown>
    </Menu>
  );
}
