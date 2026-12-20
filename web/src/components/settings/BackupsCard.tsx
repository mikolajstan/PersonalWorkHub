import {
  Button,
  Card,
  Code,
  Group,
  List,
  NumberInput,
  Skeleton,
  Stack,
  Text,
  Title,
} from "@mantine/core";
import { notifications } from "@mantine/notifications";
import { IconDatabaseExport } from "@tabler/icons-react";
import { BACKUP_RETENTION_DAYS_MAX, BACKUP_RETENTION_DAYS_MIN } from "@workhub/shared";
import { useBackUpNow, useBackups } from "../../api/backups";
import { useSettings, useUpdateSettings } from "../../api/settings";
import { backupLabel, formatSize } from "../../lib/format";
import { useDraft } from "../../lib/useDraft";
import { HelpTip } from "../HelpTip";

/** How many of the latest copies are listed. */
const SHOWN = 5;

/**
 * Copies of the database: one a day, and one before each update. The copies are plain database
 * files, so restoring one means putting it in the place of the live file (see the text below).
 */
export function BackupsCard() {
  const backups = useBackups().data;
  const settings = useSettings();
  const updateSettings = useUpdateSettings();
  const backUpNow = useBackUpNow();
  const savedDays = settings.data?.backupRetentionDays;
  // What you type, saved when you leave the box. Empty or out of range goes back.
  const [days, setDays] = useDraft<string | number>(savedDays ?? "");

  function saveDays() {
    const value = Number(days);
    const valid =
      Number.isInteger(value) &&
      value >= BACKUP_RETENTION_DAYS_MIN &&
      value <= BACKUP_RETENTION_DAYS_MAX;
    if (!valid || savedDays === undefined) setDays(savedDays ?? "");
    else if (value !== savedDays) updateSettings.mutate({ backupRetentionDays: value });
  }

  function backUp() {
    backUpNow.mutate(undefined, {
      onSuccess: () => notifications.show({ color: "green", message: "Backup saved" }),
    });
  }

  const latest = backups?.items[0];

  return (
    <Card withBorder padding="md">
      <Group gap={4}>
        <Title order={4}>Backups</Title>
        <HelpTip>
          A copy is a complete database file. Old copies are deleted after the days you set, but the
          newest one always stays.
        </HelpTip>
      </Group>

      {!backups ? (
        <Skeleton h={80} mt="sm" />
      ) : !backups.enabled ? (
        <Text size="sm" mt={4}>
          Backups are off: {backups.reason}. To turn them on, set BACKUP_DIR in .env to a folder
          (the default is data/backups) and restart the app.
        </Text>
      ) : (
        <Stack gap="sm" mt={4}>
          <Text size="sm" c="dimmed">
            {backups.automatic ? (
              <>
                A copy of the database is saved every day in <Code>{backups.folder}</Code>, and
                before each update.
              </>
            ) : (
              <>
                This is the dev database: copies are saved in <Code>{backups.folder}</Code> only
                when you press the button.
              </>
            )}{" "}
            {latest ? `The last one: ${backupLabel(latest.createdAt)}.` : "There is none yet."}
          </Text>

          <Group align="flex-end" gap="lg">
            <Button
              w="fit-content"
              leftSection={<IconDatabaseExport size={16} />}
              loading={backUpNow.isPending}
              onClick={backUp}
            >
              Back up now
            </Button>
            <NumberInput
              label="Keep copies for (days)"
              description="Lowering it deletes older copies right away."
              maw={260}
              min={BACKUP_RETENTION_DAYS_MIN}
              max={BACKUP_RETENTION_DAYS_MAX}
              allowDecimal={false}
              allowNegative={false}
              disabled={!settings.data}
              value={days}
              onChange={setDays}
              onBlur={saveDays}
              onKeyDown={(event) => {
                if (event.key === "Enter") event.currentTarget.blur();
              }}
            />
          </Group>

          {backups.items.length > 0 && (
            <List size="sm" spacing={2}>
              {backups.items.slice(0, SHOWN).map((backup) => (
                <List.Item key={backup.name}>
                  {backupLabel(backup.createdAt)}, {formatSize(backup.size)}
                  {backup.name.endsWith("-before-update.sqlite") && (
                    <Text span size="sm" c="dimmed">
                      {" "}
                      (before an update)
                    </Text>
                  )}
                </List.Item>
              ))}
              {backups.items.length > SHOWN && (
                <List.Item>
                  <Text span size="sm" c="dimmed">
                    and {backups.items.length - SHOWN} older
                  </Text>
                </List.Item>
              )}
            </List>
          )}

          <div>
            <Text size="sm" fw={500}>
              How to restore
            </Text>
            <Text size="sm" c="dimmed">
              Stop the app (Ctrl+C in its terminal). Copy the backup you want, from the folder
              above, over <Code>data/workhub.sqlite</Code>, and delete{" "}
              <Code>workhub.sqlite-wal</Code> and <Code>workhub.sqlite-shm</Code> next to it if they
              are there. Then start the app again with <Code>npm start</Code>.
            </Text>
          </div>
        </Stack>
      )}
    </Card>
  );
}
