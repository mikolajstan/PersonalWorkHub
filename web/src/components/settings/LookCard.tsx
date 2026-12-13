import {
  Box,
  Card,
  Group,
  Radio,
  SegmentedControl,
  SimpleGrid,
  Stack,
  Text,
  Title,
  useMantineColorScheme,
  type MantineColorScheme,
} from "@mantine/core";
import type { CSSProperties } from "react";
import { setAppTheme, useAppTheme, type AppTheme } from "../../lib/appTheme";

const LOOKS: { value: AppTheme; label: string; description: string }[] = [
  {
    value: "classic",
    label: "Classic",
    description: "Plain, solid panels with indigo.",
  },
  {
    value: "glass",
    label: "Liquid Glass",
    description: "See-through frosted panels over a soft coloured background, round pill buttons.",
  },
];

/** A tiny drawing of each look: a side menu and two cards. */
function Preview({ look }: { look: AppTheme }) {
  const glass = look === "glass";
  const panel: CSSProperties = glass
    ? {
        background: "rgba(255,255,255,.55)",
        border: "1px solid rgba(255,255,255,.7)",
        boxShadow: "inset 0 1px 0 #fff, 0 4px 12px rgba(30,45,90,.12)",
        borderRadius: 8,
      }
    : { background: "#fff", border: "1px solid #dee2e6", borderRadius: 4 };
  return (
    <Box
      aria-hidden
      h={64}
      p={6}
      style={{
        borderRadius: 10,
        display: "flex",
        gap: 6,
        background: glass
          ? "radial-gradient(circle at 10% 10%, #9ccaff, transparent 60%), radial-gradient(circle at 90% 30%, #ffcfb0, transparent 60%), radial-gradient(circle at 50% 110%, #a6e6d3, transparent 60%), #e8edf7"
          : "#f1f3f5",
      }}
    >
      <Box w={28} style={panel} />
      <Stack gap={6} style={{ flex: 1 }}>
        <Box h={20} style={panel} />
        <Group gap={6} style={{ flex: 1 }}>
          <Box h="100%" style={{ ...panel, flex: 1 }} />
          <Box
            w={26}
            h={10}
            style={{
              borderRadius: glass ? 999 : 3,
              background: glass ? "#228be6" : "#4c6ef5",
              alignSelf: "flex-end",
            }}
          />
        </Group>
      </Stack>
    </Box>
  );
}

/** Settings > App: the app's look (#theme) and light or dark. Both are kept in this browser. */
export function LookCard() {
  const look = useAppTheme();
  const { colorScheme, setColorScheme } = useMantineColorScheme();

  return (
    <Card withBorder padding="md">
      <Title order={4}>Look</Title>
      <Text size="sm" c="dimmed" mt={4} mb="sm">
        How the app looks in this browser. Another computer keeps its own choice.
      </Text>
      <Radio.Group value={look} onChange={(value) => setAppTheme(value as AppTheme)}>
        <SimpleGrid cols={{ base: 1, xs: 2 }} spacing="sm">
          {LOOKS.map((item) => (
            <Radio.Card key={item.value} value={item.value} p="sm" radius="md">
              <Stack gap={8}>
                <Preview look={item.value} />
                <Group gap="xs" wrap="nowrap" align="flex-start">
                  <Radio.Indicator />
                  <div>
                    <Text fw={600} size="sm">
                      {item.label}
                    </Text>
                    <Text size="xs" c="dimmed">
                      {item.description}
                    </Text>
                  </div>
                </Group>
              </Stack>
            </Radio.Card>
          ))}
        </SimpleGrid>
      </Radio.Group>
      <Group mt="md" gap="sm">
        <Text size="sm" fw={500}>
          Light or dark
        </Text>
        <SegmentedControl
          size="xs"
          value={colorScheme}
          onChange={(value) => setColorScheme(value as MantineColorScheme)}
          data={[
            { value: "light", label: "Light" },
            { value: "dark", label: "Dark" },
            { value: "auto", label: "Like the system" },
          ]}
        />
      </Group>
    </Card>
  );
}
