import { ColorSwatch, Popover, UnstyledButton } from "@mantine/core";
import { isPaletteColor, type Color } from "@workhub/shared";
import { useState } from "react";
import { colorCss } from "../lib/colors";
import { ColorChooser, type ColorChooserProps } from "./ColorChooser";

/**
 * A colour dot that opens the colour chooser. Clicking a ready-made colour saves it and closes;
 * a picked or typed colour is saved and leaves it open, to adjust further.
 */
export function ColorMenu({ value, onChange, warn }: ColorChooserProps) {
  const [opened, setOpened] = useState(false);

  return (
    <Popover opened={opened} onChange={setOpened} position="bottom-start" shadow="md" trapFocus>
      <Popover.Target>
        <UnstyledButton aria-label="Change colour" onClick={() => setOpened((open) => !open)}>
          <ColorSwatch color={colorCss(value)} size={18} />
        </UnstyledButton>
      </Popover.Target>
      <Popover.Dropdown p="xs">
        <ColorChooser
          value={value}
          warn={warn}
          onChange={(color) => {
            onChange(color);
            if (isPaletteColor(color)) setOpened(false);
          }}
        />
      </Popover.Dropdown>
    </Popover>
  );
}
