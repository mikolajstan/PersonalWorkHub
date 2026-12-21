import { Alert, Button, Group, Loader, Modal, Stack, Text } from "@mantine/core";
import { notifications } from "@mantine/notifications";
import { IconCopy, IconRefresh } from "@tabler/icons-react";
import type { ReviewSummary } from "@workhub/shared";
import { ApiRequestError } from "../../api/client";
import { Markdown } from "../Markdown";

interface Props {
  opened: boolean;
  onClose: () => void;
  /** The range, as written on the page: "Fri 18 – Sun 20 Dec 2026". */
  title: string;
  /** How many entries and notes the agent is sent, for the waiting message. */
  entries: number;
  notes: number;
  summary: ReviewSummary | undefined;
  loading: boolean;
  error: Error | null;
  /** Asks the agent again. */
  onRetry: () => void;
}

/**
 * The agent's summary of the range, in a pop-up over the page, so the list behind it stays as it
 * was. It's written once for each click on "Summarize with agent" and isn't saved.
 */
export function SummaryModal({
  opened,
  onClose,
  title,
  entries,
  notes,
  summary,
  loading,
  error,
  onRetry,
}: Props) {
  const copy = () => {
    if (!summary) return;
    void navigator.clipboard
      .writeText(summary.summary)
      .then(() => notifications.show({ message: "Summary copied", color: "green" }));
  };

  return (
    <Modal opened={opened} onClose={onClose} title={`Summary: ${title}`} size="lg" centered>
      <Stack gap="md">
        {loading && (
          <Group gap="sm" py="md" data-testid="summary-loading">
            <Loader size="sm" />
            <Text size="sm">
              Sending {entries} time {entries === 1 ? "entry" : "entries"} and {notes}{" "}
              {notes === 1 ? "note" : "notes"} to the agent. This takes up to a minute.
            </Text>
          </Group>
        )}
        {!loading && error && (
          <Alert color="red" title="The agent couldn't write the summary">
            {error instanceof ApiRequestError || error instanceof Error
              ? error.message
              : String(error)}
          </Alert>
        )}
        {!loading && summary && (
          <div data-testid="summary-text">
            <Markdown>{summary.summary}</Markdown>
          </div>
        )}
        <Group justify="space-between" wrap="wrap">
          <Text size="xs" c="dimmed">
            {summary && !loading
              ? `Written by ${summary.model} from ${summary.entries} time ${summary.entries === 1 ? "entry" : "entries"} and ${summary.notes} ${summary.notes === 1 ? "note" : "notes"}. Not saved.`
              : "Not saved."}
          </Text>
          <Group gap="xs">
            <Button
              variant="default"
              size="xs"
              leftSection={<IconCopy size={14} />}
              onClick={copy}
              disabled={!summary || loading}
            >
              Copy as Markdown
            </Button>
            <Button
              variant="default"
              size="xs"
              leftSection={<IconRefresh size={14} />}
              onClick={onRetry}
              disabled={loading}
            >
              {error && !summary ? "Try again" : "Write it again"}
            </Button>
            <Button size="xs" onClick={onClose}>
              Close
            </Button>
          </Group>
        </Group>
      </Stack>
    </Modal>
  );
}
