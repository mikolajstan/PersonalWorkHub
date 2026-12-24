import {
  Badge,
  Button,
  Card,
  Code,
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
import { AGENT_GUIDELINES_MAX } from "@workhub/shared";
import { useState } from "react";
import { useSettings, useUpdateSettings } from "../../api/settings";
import { Markdown } from "../Markdown";
import { FormActions } from "../Buttons";

/**
 * How agents (claude) work on a task, for every client: the work-hub-task skill in the repository
 * loads these from the API. A client's or project's guidelines override them. Until changed, it's
 * the app's built-in text.
 */
export function AgentGuidelinesCard() {
  const settings = useSettings();
  const updateSettings = useUpdateSettings();
  const [draft, setDraft] = useState<string | null>(null);
  const [askingReset, setAskingReset] = useState(false);
  const data = settings.data;

  const save = (agentGuidelines: string | null) =>
    updateSettings.mutateAsync({ agentGuidelines }).then(
      () => setDraft(null),
      () => {}, // Stay open with what you typed. The reason is shown as a notification.
    );

  return (
    <Card withBorder padding="md">
      <Group justify="space-between" mb={4}>
        <Group gap="xs">
          <Title order={4}>Agent guidelines</Title>
          {data?.agentGuidelinesDefault && (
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
            onClick={() => setDraft(data.agentGuidelines)}
          >
            Edit
          </Button>
        )}
      </Group>
      <Text size="sm" c="dimmed" mb="sm">
        How claude works on a task, for every client: what to read first, git, branches, delivery,
        notes and statuses. The <Code>work-hub-task</Code> skill loads them before a task. A
        client&apos;s or project&apos;s guidelines override them, and a project&apos;s override its
        client&apos;s.
      </Text>

      {!data ? (
        <Skeleton h={120} />
      ) : draft === null ? (
        <ScrollArea.Autosize mah={420} type="auto">
          <Markdown>{data.agentGuidelines}</Markdown>
        </ScrollArea.Autosize>
      ) : (
        <Stack gap="md">
          <Textarea
            aria-label="Agent guidelines"
            description="Markdown works. Saving an empty text goes back to the built-in one."
            autosize
            minRows={12}
            maxRows={30}
            maxLength={AGENT_GUIDELINES_MAX}
            value={draft}
            onChange={(event) => setDraft(event.currentTarget.value)}
            styles={{ input: { fontFamily: "var(--mantine-font-family-monospace)" } }}
            data-autofocus
          />
          <FormActions
            left={
              !data.agentGuidelinesDefault && (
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
                      Replace your guidelines with the app&apos;s built-in text? Yours are gone
                      after that.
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
