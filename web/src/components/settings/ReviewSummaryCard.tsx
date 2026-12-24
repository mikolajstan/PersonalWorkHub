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
import { REVIEW_SUMMARY_PROMPT_MAX } from "@workhub/shared";
import { useState } from "react";
import { useSettings, useUpdateSettings } from "../../api/settings";
import { FormActions } from "../Buttons";

const monospace = { fontFamily: "var(--mantine-font-family-monospace)" };

/**
 * What the Review page's "Summarize with agent" asks the agent to write. It is sent every time,
 * with the range's time entries and notes under it. Until changed, it's the app's built-in text.
 */
export function ReviewSummaryCard() {
  const settings = useSettings();
  const updateSettings = useUpdateSettings();
  const [draft, setDraft] = useState<string | null>(null);
  const [askingReset, setAskingReset] = useState(false);
  const data = settings.data;

  const save = (reviewSummaryPrompt: string | null) =>
    updateSettings.mutateAsync({ reviewSummaryPrompt }).then(
      () => setDraft(null),
      () => {}, // Stay open with what you typed. The reason is shown as a notification.
    );

  return (
    <Card withBorder padding="md" data-testid="review-summary-card">
      <Group justify="space-between" mb={4}>
        <Group gap="xs">
          <Title order={4}>Review summary request</Title>
          {data?.reviewSummaryPromptDefault && (
            <Badge variant="light" color="gray" size="sm">
              Built-in
            </Badge>
          )}
        </Group>
        {data && draft === null && (
          <Button
            variant="subtle"
            size="compact-sm"
            leftSection={<IconPencil size={14} />}
            onClick={() => setDraft(data.reviewSummaryPrompt)}
          >
            Edit
          </Button>
        )}
      </Group>
      <Text size="sm" c="dimmed" mb="sm">
        What &ldquo;Summarize with agent&rdquo; on the Review page asks the agent to write: how to
        group the tasks, what to put in, the language and the format. The range, its tasks, their
        time entries and notes are added under this text every time, so don&apos;t paste them in.
      </Text>

      {!data ? (
        <Skeleton h={120} />
      ) : draft === null ? (
        <ScrollArea.Autosize mah={320} type="auto">
          <Text size="sm" style={{ ...monospace, whiteSpace: "pre-wrap" }}>
            {data.reviewSummaryPrompt}
          </Text>
        </ScrollArea.Autosize>
      ) : (
        <Stack gap="md">
          <Textarea
            aria-label="Review summary request"
            description="Plain text. Saving an empty text goes back to the built-in one."
            autosize
            minRows={10}
            maxRows={24}
            maxLength={REVIEW_SUMMARY_PROMPT_MAX}
            value={draft}
            onChange={(event) => setDraft(event.currentTarget.value)}
            styles={{ input: monospace }}
            data-autofocus
          />
          <FormActions
            left={
              !data.reviewSummaryPromptDefault && (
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
                      Replace your request with the app&apos;s built-in text? Yours is gone after
                      that.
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
