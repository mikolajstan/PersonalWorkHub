import {
  Alert,
  Button,
  Card,
  Code,
  CopyButton,
  Group,
  Skeleton,
  Stack,
  Text,
  Title,
} from "@mantine/core";
import { IconCheck, IconCopy, IconInfoCircle } from "@tabler/icons-react";
import { MCP_SERVER_NAME, type McpStatus } from "@workhub/shared";
import type { ReactNode } from "react";
import { useMcpStatus } from "../../api/mcp";

/** How to connect claude and other AI apps to the app's MCP server, ready to copy. */
export function McpCard() {
  const status = useMcpStatus().data;

  return (
    <Card withBorder padding="md" data-testid="mcp-card">
      <Title order={4}>Connect claude and other AI apps</Title>
      <Text size="sm" c="dimmed" mt={4} mb="sm">
        Chats in the app&apos;s terminal have the Work Hub&apos;s tools already. To use them in
        claude anywhere else on this computer, connect it once. It works while the app is running.
      </Text>
      {!status ? (
        <Skeleton h={120} />
      ) : status.enabled ? (
        <Snippets status={status} />
      ) : (
        <Text size="sm">It&apos;s switched off. Turn on the MCP server under Modules above.</Text>
      )}
    </Card>
  );
}

function Snippets({ status: { url, database } }: { status: McpStatus }) {
  const dev = database === "dev";
  // The dev copy gets a name of its own, so connecting it doesn't replace your real data's.
  const name = dev ? `${MCP_SERVER_NAME}-dev` : MCP_SERVER_NAME;
  const desktop = {
    mcpServers: {
      [name]: {
        command: "npx",
        args: [
          "-y",
          "mcp-remote",
          url,
          "--transport",
          "http-only",
          "--header",
          "X-Work-Hub-Agent:claude-desktop",
        ],
      },
    },
  };

  return (
    <Stack gap="md">
      {dev && (
        <Alert variant="light" icon={<IconInfoCircle size={18} />}>
          This is the dev copy. To connect claude to your real data, use this card in the app
          started with npm start.
        </Alert>
      )}
      <Snippet
        title="Claude Code"
        copyLabel="Copy the Claude Code command"
        code={`claude mcp add --transport http --scope user ${name} ${url}`}
      >
        <Text size="xs" c="dimmed">
          Run it in any terminal. claude asks before it uses a tool the first time.
        </Text>
      </Snippet>
      <Snippet
        title="Claude Desktop"
        help="Settings, Developer, Edit config; add this and restart it. It needs Node, and uses the mcp-remote package as a bridge, because Claude Desktop can't open a local address itself."
        copyLabel="Copy the Claude Desktop config"
        code={JSON.stringify(desktop, null, 2)}
      />
      <Snippet
        title="Another AI app"
        help="The address, for apps that take the address of an MCP server (Streamable HTTP)."
        copyLabel="Copy the address"
        code={url}
      />
    </Stack>
  );
}

/** A title, what to do with it, and the text to copy. */
function Snippet({
  title,
  help,
  copyLabel,
  code,
  children,
}: {
  title: string;
  help?: string;
  copyLabel: string;
  code: string;
  children?: ReactNode;
}) {
  return (
    <Stack gap={6}>
      <Group justify="space-between" wrap="nowrap">
        <Title order={5}>{title}</Title>
        <CopyButton value={code}>
          {({ copied, copy }) => (
            <Button
              variant="default"
              size="compact-xs"
              leftSection={copied ? <IconCheck size={14} /> : <IconCopy size={14} />}
              aria-label={copied ? "Copied" : copyLabel}
              onClick={copy}
            >
              {copied ? "Copied" : "Copy"}
            </Button>
          )}
        </CopyButton>
      </Group>
      {help && (
        <Text size="sm" c="dimmed">
          {help}
        </Text>
      )}
      {/* Long lines wrap, so they stay inside the card on a phone. */}
      <Code block style={{ whiteSpace: "pre-wrap", overflowWrap: "anywhere" }}>
        {code}
      </Code>
      {children}
    </Stack>
  );
}
