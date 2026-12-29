import {
  Badge,
  Button,
  Card,
  Group,
  Popover,
  ScrollArea,
  Skeleton,
  Stack,
  Text,
  Textarea,
  Title,
} from "@mantine/core";
import { IconPencil } from "@tabler/icons-react";
import { useState, type ReactNode } from "react";
import { useSettings, useUpdateSettings } from "../../api/settings";
import { FormActions } from "../Buttons";
import { Markdown } from "../Markdown";

const monospace = { fontFamily: "var(--mantine-font-family-monospace)" };

/**
 * A text the app has a built-in version of, which you can replace with your own, and go back from:
 * what agents are told in different places. `setting` is its field in the settings.
 */
export function AppTextCard({
  setting,
  title,
  maxLength,
  markdown = false,
  testId,
  children,
}: {
  setting: "agentGuidelines" | "projectSetupPrompt" | "reviewSummaryPrompt";
  title: string;
  maxLength: number;
  /** Shows it as Markdown, for a text to read. Otherwise as it's sent, for a short request. */
  markdown?: boolean;
  testId?: string;
  /** What it's for, and who reads it. */
  children: ReactNode;
}) {
  const settings = useSettings();
  const updateSettings = useUpdateSettings();
  const [draft, setDraft] = useState<string | null>(null);
  const [askingReset, setAskingReset] = useState(false);
  const text = settings.data?.[setting];
  const builtIn = settings.data?.[`${setting}Default`];

  const save = (value: string | null) =>
    updateSettings.mutateAsync({ [setting]: value }).then(
      () => setDraft(null),
      () => {}, // Stay open with what you typed. The reason is shown as a notification.
    );

  return (
    <Card withBorder padding="md" data-testid={testId}>
      <Group justify="space-between" mb={4}>
        <Group gap="xs">
          <Title order={4}>{title}</Title>
          {builtIn && (
            <Badge variant="light" color="gray" size="sm">
              Built-in
            </Badge>
          )}
        </Group>
        {text !== undefined && draft === null && (
          <Button
            variant="subtle"
            size="compact-sm"
            leftSection={<IconPencil size={14} />}
            onClick={() => setDraft(text)}
          >
            Edit
          </Button>
        )}
      </Group>
      <Text size="sm" c="dimmed" mb="sm">
        {children}
      </Text>

      {text === undefined ? (
        <Skeleton h={120} />
      ) : draft === null ? (
        <ScrollArea.Autosize mah={420} type="auto">
          {markdown ? (
            <Markdown>{text}</Markdown>
          ) : (
            <Text size="sm" style={{ ...monospace, whiteSpace: "pre-wrap" }}>
              {text}
            </Text>
          )}
        </ScrollArea.Autosize>
      ) : (
        <Stack gap="md">
          <Textarea
            aria-label={title}
            description={`${markdown ? "Markdown works" : "Plain text"}. Saving an empty text goes back to the built-in one.`}
            autosize
            minRows={12}
            maxRows={30}
            maxLength={maxLength}
            value={draft}
            onChange={(event) => setDraft(event.currentTarget.value)}
            styles={{ input: monospace }}
            data-autofocus
          />
          <FormActions
            left={
              !builtIn && (
                <Popover opened={askingReset} onChange={setAskingReset} withArrow shadow="md">
                  <Popover.Target>
                    <Button
                      size="xs"
                      variant="subtle"
                      color="red"
                      onClick={() => setAskingReset((o) => !o)}
                    >
                      Use the built-in text
                    </Button>
                  </Popover.Target>
                  <Popover.Dropdown>
                    <Text size="sm" mb="md" maw={260}>
                      Replace your text with the app&apos;s built-in one? Yours is gone after that.
                    </Text>
                    <FormActions>
                      <Button size="xs" variant="default" onClick={() => setAskingReset(false)}>
                        Keep mine
                      </Button>
                      <Button
                        size="xs"
                        color="red"
                        onClick={() => {
                          setAskingReset(false);
                          void save(null);
                        }}
                      >
                        Replace
                      </Button>
                    </FormActions>
                  </Popover.Dropdown>
                </Popover>
              )
            }
          >
            <Button size="xs" variant="default" onClick={() => setDraft(null)}>
              Cancel
            </Button>
            <Button size="xs" loading={updateSettings.isPending} onClick={() => save(draft)}>
              Save
            </Button>
          </FormActions>
        </Stack>
      )}
    </Card>
  );
}
