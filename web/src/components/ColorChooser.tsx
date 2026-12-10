import {
  ColorPicker,
  ColorSwatch,
  Group,
  Stack,
  Text,
  TextInput,
  UnstyledButton,
  useMantineTheme,
} from "@mantine/core";
import { IconAlertTriangle } from "@tabler/icons-react";
import { COLORS, HEX_COLOR_PATTERN, type Color, type HexColor } from "@workhub/shared";
import { colorCss, colorHex } from "../lib/colors";
import { useDraft } from "../lib/useDraft";

export interface ColorChooserProps {
  value: Color;
  /**
   * Called with a ready-made colour when you click its swatch, or with a hex colour when you
   * let go of the picker or confirm a typed hex. Not called while you drag.
   */
  onChange: (color: Color) => void;
  /** Says why a colour is a poor choice (e.g. it looks like another group's), or null. */
  warn?: (color: Color) => string | null;
}

/**
 * The app's 13 ready-made colours, and under them a picker and a hex field for any other colour.
 * The ready-made ones come with a light and a dark shade, so they suit both colour schemes; a
 * picked colour stays the same in both.
 */
export function ColorChooser({ value, onChange, warn }: ColorChooserProps) {
  const theme = useMantineTheme();
  // The colour being picked: it follows the picker while you drag, before it's saved.
  const [draft, setDraft] = useDraft<Color>(value);
  // What's in the hex field, which can be half typed. It follows the draft.
  const [text, setText] = useDraft(colorHex(theme, draft));
  const typedHex = HEX_COLOR_PATTERN.test(text.trim());
  const warning = warn?.(draft) ?? null;

  function choose(color: Color) {
    setDraft(color);
    if (color !== value) onChange(color);
  }

  // Saves a typed hex, or puts back the last good one when it isn't a full hex colour.
  function confirmText() {
    if (typedHex) choose(text.trim().toLowerCase() as HexColor);
    else setText(colorHex(theme, draft));
  }

  return (
    <Stack gap="xs" w={232}>
      <Group gap={6}>
        {COLORS.map((color) => (
          <UnstyledButton
            key={color}
            onClick={() => choose(color)}
            aria-label={color}
            aria-pressed={color === draft}
          >
            <ColorSwatch
              color={colorCss(color)}
              size={22}
              style={{
                outline: color === draft ? "2px solid var(--mantine-color-text)" : undefined,
                outlineOffset: 1,
              }}
            />
          </UnstyledButton>
        ))}
      </Group>
      <Text size="xs" c="dimmed" mt={4}>
        Or any colour
      </Text>
      <ColorPicker
        format="hex"
        size="sm"
        fullWidth
        value={colorHex(theme, draft)}
        onChange={(hex) => setDraft(hex.toLowerCase() as HexColor)}
        onChangeEnd={(hex) => choose(hex.toLowerCase() as HexColor)}
        saturationLabel="Saturation and brightness"
        hueLabel="Hue"
      />
      <TextInput
        size="xs"
        aria-label="Hex colour"
        placeholder="#3a7bd5"
        leftSection={<ColorSwatch color={colorCss(draft)} size={14} />}
        value={text}
        onChange={(event) => setText(event.currentTarget.value)}
        onBlur={confirmText}
        onKeyDown={(event) => {
          if (event.key === "Enter") {
            event.preventDefault(); // inside a form, Enter would also submit it
            confirmText();
          }
        }}
        error={!typedHex && text.trim().length >= 7 ? "Six hex digits after #" : undefined}
      />
      {warning && (
        <Group gap={6} wrap="nowrap" align="flex-start">
          <IconAlertTriangle
            size={14}
            color="var(--mantine-color-yellow-filled)"
            style={{ flexShrink: 0, marginTop: 2 }}
          />
          <Text size="xs" c="dimmed">
            {warning}
          </Text>
        </Group>
      )}
    </Stack>
  );
}
