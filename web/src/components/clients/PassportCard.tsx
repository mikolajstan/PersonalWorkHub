import {
  Anchor,
  Button,
  Card,
  CloseButton,
  Group,
  Stack,
  Table,
  Text,
  Textarea,
  TextInput,
} from "@mantine/core";
import { IconFolder, IconPencil, IconPlus, IconWorld } from "@tabler/icons-react";
import type { PassportField } from "@workhub/shared";
import { useState, type ReactNode } from "react";
import { looksLikeUrl, toUrl } from "../../lib/format";
import { Markdown } from "../Markdown";
import { CardTitle } from "./CardTitle";
import { SortableList } from "../SortableList";

/** A passport detail in the form, with a temporary id for dragging. */
type FormField = PassportField & { id: number };
let nextFieldId = 1;

export interface Passport {
  domain: string | null;
  /** Where an agent starts when a task is sent to it. */
  workFolder: string | null;
  guidelines: string | null;
  passportFields: PassportField[];
}

interface PassportCardProps {
  passport: Passport;
  /**
   * Saves the changes. The form closes once the API has saved them, and stays open (with what
   * you typed) if it refuses. Leave this out to show the passport without an Edit button.
   */
  onSave?: (passport: Passport) => Promise<unknown>;
  /** Explains what this passport is for, shown when it's empty. */
  emptyHint: string;
  title?: string;
  /** Shown at the top right instead of the Edit button, e.g. a link. */
  headerRight?: ReactNode;
  /** Folds the card under its title, for a narrow page. Left out, it's always open. */
  fold?: { open: boolean; toggle: () => void };
}

/** A client's or project's passport: domain, how to work with them, and any custom details. */
export function PassportCard({
  passport,
  onSave,
  emptyHint,
  title = "Passport",
  headerRight,
  fold,
}: PassportCardProps) {
  const [editing, setEditing] = useState(false);
  // A form being filled in stays open, whatever the page's width does.
  const open = !fold || fold.open || editing;

  return (
    <Card withBorder padding="md">
      <Group justify="space-between" mb={open ? "xs" : 0}>
        <CardTitle title={title} open={open} onToggle={fold?.toggle} />
        {headerRight}
        {open && onSave && !editing && (
          <Button
            variant="subtle"
            size="compact-sm"
            leftSection={<IconPencil size={14} />}
            onClick={() => setEditing(true)}
          >
            Edit
          </Button>
        )}
      </Group>
      {!open ? null : editing && onSave ? (
        <PassportForm
          passport={passport}
          onCancel={() => setEditing(false)}
          onSave={(value) =>
            onSave(value).then(
              () => setEditing(false),
              () => {}, // Stay open. The reason is already shown as a notification.
            )
          }
        />
      ) : (
        <PassportView passport={passport} emptyHint={emptyHint} />
      )}
    </Card>
  );
}

function PassportView({ passport, emptyHint }: { passport: Passport; emptyHint: string }) {
  const empty =
    !passport.domain &&
    !passport.workFolder &&
    !passport.guidelines &&
    passport.passportFields.length === 0;
  if (empty) {
    return (
      <Text size="sm" c="dimmed">
        {emptyHint}
      </Text>
    );
  }

  return (
    <Stack gap="sm">
      {passport.domain && (
        <Group gap={6}>
          <IconWorld size={16} />
          <Anchor href={toUrl(passport.domain)} target="_blank" rel="noreferrer" size="sm">
            {passport.domain}
          </Anchor>
        </Group>
      )}
      {passport.workFolder && (
        <Group gap={6} wrap="nowrap" align="flex-start" title="Where an agent starts">
          <IconFolder size={16} style={{ flexShrink: 0, marginTop: 2 }} />
          <Text size="sm" ff="monospace" style={{ wordBreak: "break-all" }}>
            {passport.workFolder}
          </Text>
        </Group>
      )}
      {passport.guidelines && <Markdown>{passport.guidelines}</Markdown>}
      {passport.passportFields.length > 0 && (
        <Table withRowBorders={false} verticalSpacing={4} fz="sm">
          <Table.Tbody>
            {passport.passportFields.map((field, index) => (
              <Table.Tr key={index}>
                <Table.Td c="dimmed" w="35%" style={{ verticalAlign: "top" }}>
                  {field.label}
                </Table.Td>
                <Table.Td style={{ wordBreak: "break-word" }}>
                  {looksLikeUrl(field.value) ? (
                    <Anchor href={toUrl(field.value)} target="_blank" rel="noreferrer" size="sm">
                      {field.value}
                    </Anchor>
                  ) : (
                    field.value
                  )}
                </Table.Td>
              </Table.Tr>
            ))}
          </Table.Tbody>
        </Table>
      )}
    </Stack>
  );
}

function PassportForm({
  passport,
  onSave,
  onCancel,
}: {
  passport: Passport;
  onSave: (passport: Passport) => void;
  onCancel: () => void;
}) {
  // The form edits a copy; nothing is sent to the API until Save.
  const [domain, setDomain] = useState(passport.domain ?? "");
  const [workFolder, setWorkFolder] = useState(passport.workFolder ?? "");
  const [guidelines, setGuidelines] = useState(passport.guidelines ?? "");
  // Each line gets an id of its own while the form is open, so it can be dragged into another
  // order; the ids aren't saved.
  const [fields, setFields] = useState<FormField[]>(() =>
    passport.passportFields.map((field) => ({ ...field, id: nextFieldId++ })),
  );

  const setField = (id: number, change: Partial<PassportField>) =>
    setFields((current) => current.map((f) => (f.id === id ? { ...f, ...change } : f)));

  return (
    <Stack gap="sm">
      <TextInput
        label="Domain"
        placeholder="example.com"
        value={domain}
        onChange={(event) => setDomain(event.currentTarget.value)}
      />
      <TextInput
        label="Work folder"
        description="Where an agent starts when a task is sent to it, like ~/work/website. A project's folder wins over its client's."
        placeholder="~/work/example.com"
        value={workFolder}
        onChange={(event) => setWorkFolder(event.currentTarget.value)}
        spellCheck={false}
        autoComplete="off"
      />
      <Textarea
        label="Guidelines"
        description="How to work with them. Markdown works."
        autosize
        minRows={3}
        value={guidelines}
        onChange={(event) => setGuidelines(event.currentTarget.value)}
      />
      <Stack gap={6}>
        <Text size="sm" fw={500}>
          Other details
        </Text>
        <SortableList
          items={fields}
          onReorder={setFields}
          gripLabel={(field) => `Drag the detail "${field.label || "new"}" to reorder it`}
        >
          {(field) => (
            <Group gap="xs" wrap="nowrap" align="flex-start">
              <TextInput
                placeholder="Label, e.g. Hosting"
                value={field.label}
                onChange={(event) => setField(field.id, { label: event.currentTarget.value })}
                w="35%"
                aria-label="Detail label"
              />
              <TextInput
                placeholder="Value"
                value={field.value}
                onChange={(event) => setField(field.id, { value: event.currentTarget.value })}
                style={{ flex: 1 }}
                aria-label="Detail value"
              />
              <CloseButton
                mt={6}
                onClick={() => setFields((current) => current.filter((f) => f.id !== field.id))}
                aria-label="Remove detail"
              />
            </Group>
          )}
        </SortableList>
        <Button
          variant="light"
          size="xs"
          w="fit-content"
          leftSection={<IconPlus size={14} />}
          onClick={() =>
            setFields((current) => [...current, { label: "", value: "", id: nextFieldId++ }])
          }
        >
          Add a detail
        </Button>
      </Stack>
      <Group justify="flex-end">
        <Button variant="default" onClick={onCancel}>
          Cancel
        </Button>
        <Button
          onClick={() =>
            onSave({
              domain: domain.trim() || null,
              workFolder: workFolder.trim() || null,
              guidelines: guidelines.trim() ? guidelines : null,
              // Lines without a label are left out.
              passportFields: fields
                .map((f) => ({ label: f.label.trim(), value: f.value.trim() }))
                .filter((f) => f.label),
            })
          }
        >
          Save
        </Button>
      </Group>
    </Stack>
  );
}
