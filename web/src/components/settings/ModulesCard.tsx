import { Card, Code, Skeleton, Stack, Switch, Text, Title } from "@mantine/core";
import { useSettings, useUpdateSettings } from "../../api/settings";
import { useTerminalStatus } from "../../api/terminal";

/**
 * Parts of the app that can be switched off. Off, a module's buttons and screens are gone and its
 * API answers that it's off; nothing it stored is deleted. The terminal is the first one.
 */
export function ModulesCard() {
  const settings = useSettings();
  const updateSettings = useUpdateSettings();
  const terminal = useTerminalStatus().data;
  // While a change is on its way, show it already, so the switch moves as soon as it's clicked.
  const pending = updateSettings.isPending ? updateSettings.variables.terminalEnabled : undefined;
  const terminalOn = pending ?? settings.data?.terminalEnabled ?? false;

  return (
    <Card withBorder padding="md">
      <Title order={4}>Modules</Title>
      <Text size="sm" c="dimmed" mt={4} mb="sm">
        Parts of the app you can switch off. A module that's off hides its buttons and screens; what
        it stored stays.
      </Text>
      {settings.data ? (
        <Stack gap="xs">
          <Switch
            label="Terminal with claude"
            description="A button in the top bar opens a terminal window that starts claude, one terminal per chat, with your earlier chats listed beside it to resume. It runs on this computer with your permissions, and only opens from this app's page on this computer. Switching it off closes the open terminals."
            checked={terminalOn}
            onChange={(event) =>
              updateSettings.mutate({ terminalEnabled: event.currentTarget.checked })
            }
          />
          {terminal && (
            <Text size="xs" c="dimmed" pl={54}>
              Starts in <Code>{terminal.folder}</Code> and runs{" "}
              <Code>{terminal.command || "just the shell"}</Code>. Change them with TERMINAL_FOLDER
              and TERMINAL_COMMAND in .env.
            </Text>
          )}
          {terminal && !terminal.available && (
            <Text size="xs" c="red" pl={54}>
              It can't run on this computer: {terminal.unavailableReason}
            </Text>
          )}
        </Stack>
      ) : (
        <Skeleton h={60} />
      )}
    </Card>
  );
}
