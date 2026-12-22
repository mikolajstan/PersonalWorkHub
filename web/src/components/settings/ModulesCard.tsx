import { Card, Code, Group, Skeleton, Stack, Switch, Text, Title } from "@mantine/core";
import { useSettings, useUpdateSettings } from "../../api/settings";
import { useTerminalStatus } from "../../api/terminal";
import { HelpTip } from "../HelpTip";

/**
 * Parts of the app that can be switched off. Off, a module's buttons and screens are gone and its
 * API answers that it's off; nothing it stored is deleted.
 */
export function ModulesCard() {
  const settings = useSettings();
  // One per switch, so each follows its own change while it's on its way.
  const updateTerminal = useUpdateSettings();
  const updateMcp = useUpdateSettings();
  const terminal = useTerminalStatus().data;
  // While a change is on its way, show it already, so the switch moves as soon as it's clicked.
  const terminalOn =
    (updateTerminal.isPending ? updateTerminal.variables.terminalEnabled : undefined) ??
    settings.data?.terminalEnabled ??
    false;
  const mcpOn =
    (updateMcp.isPending ? updateMcp.variables.mcpEnabled : undefined) ??
    settings.data?.mcpEnabled ??
    false;

  return (
    <Card withBorder padding="md">
      <Group gap={4}>
        <Title order={4}>Modules</Title>
        <HelpTip>A module that's off hides its buttons and screens; what it stored stays.</HelpTip>
      </Group>
      <Text size="sm" c="dimmed" mt={4} mb="sm">
        Parts of the app you can switch off.
      </Text>
      {settings.data ? (
        <Stack gap="xs">
          <Switch
            label="Terminal with claude"
            description="A terminal window in the top bar that starts claude, one per chat. Off closes the open terminals."
            checked={terminalOn}
            onChange={(event) =>
              updateTerminal.mutate({ terminalEnabled: event.currentTarget.checked })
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
          <Switch
            mt="xs"
            label="MCP server for claude"
            description="Lets claude and other AI apps read and change your tasks with tools of their own. Off, they can't use them; chats already open lose them too."
            checked={mcpOn}
            onChange={(event) => updateMcp.mutate({ mcpEnabled: event.currentTarget.checked })}
          />
        </Stack>
      ) : (
        <Skeleton h={60} />
      )}
    </Card>
  );
}
