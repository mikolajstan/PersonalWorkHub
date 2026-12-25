import {
  Autocomplete,
  Button,
  Checkbox,
  Divider,
  Group,
  Skeleton,
  Stack,
  TagsInput,
  Text,
  Textarea,
  Title,
} from "@mantine/core";
import { useDebouncedValue } from "@mantine/hooks";
import { IconPlayerPlay, IconPlus } from "@tabler/icons-react";
import {
  TERMINAL_PROMPT_MAX,
  type AgentModel,
  type TerminalChat,
  type TerminalStatus,
} from "@workhub/shared";
import { useState, type FormEvent, type KeyboardEvent } from "react";
import { useTerminalChats } from "../api/terminal";
import { fromNow } from "../lib/format";
import { AgentModelSelect } from "./AgentModelSelect";
import { allWhenChosen, folderSuggestions } from "./folders";
import classes from "./terminal.module.css";
import type { OpenOptions } from "./useTerminals";
import { FormActions } from "../components/Buttons";

interface Props {
  status: TerminalStatus;
  /** The claude chats open already, left out of the earlier ones. */
  openChatIds: Set<string | null>;
  onOpen: (options: OpenOptions) => void;
  /** Back to the terminal shown before. None when no terminal is open. */
  onCancel?: () => void;
}

/**
 * What the terminal shows before a chat starts: where to start it (the app's folder, or a
 * project's), which other folders claude may reach, and the earlier chats in that folder to resume
 * instead. It's there when the window opens with no terminal, and behind the New chat button.
 */
export function NewChat({ status, openChatIds, onOpen, onCancel }: Props) {
  const [suggestions] = useState(() => folderSuggestions(status.folder));
  const [prompt, setPrompt] = useState("");
  const [folder, setFolder] = useState(status.folder);
  const [addDirs, setAddDirs] = useState<string[]>([]);
  const [model, setModel] = useState<AgentModel | undefined>();
  const [trust, setTrust] = useState(false);
  const [chatsFolder] = useDebouncedValue(folder.trim() || status.folder, 400);
  const chats = useTerminalChats(status.chats, chatsFolder);
  const earlier = (chats.data?.items ?? []).filter((chat) => !openChatIds.has(chat.id));

  function start(event?: FormEvent) {
    event?.preventDefault();
    const chosen = folder.trim() || status.folder;
    onOpen({
      folder: chosen,
      addDirs: status.chats ? addDirs : [],
      ...(status.chats && prompt.trim() ? { prompt: prompt.trim() } : {}),
      ...(status.chats && model ? { model } : {}),
      ...(status.chats && trust ? { trust } : {}),
    });
  }

  function keys(event: KeyboardEvent) {
    if (event.key === "Enter" && (event.ctrlKey || event.metaKey)) {
      event.preventDefault();
      start();
    }
  }

  function resume(chat: TerminalChat) {
    onOpen({ resume: chat.id, folder: chatsFolder });
  }

  return (
    <div className={classes.start}>
      <Stack component="form" onSubmit={start} gap="md" maw={560} mx="auto">
        <Title order={4}>{status.chats ? "New claude chat" : "New terminal"}</Title>
        {status.chats && (
          <Textarea
            label="Prompt"
            description="The first message of the new chat. Leave it empty to write it in the terminal. Ctrl+Enter or ⌘+Enter starts."
            autosize
            minRows={3}
            maxRows={10}
            maxLength={TERMINAL_PROMPT_MAX}
            value={prompt}
            onChange={(event) => setPrompt(event.currentTarget.value)}
            onKeyDown={keys}
            data-autofocus
          />
        )}
        <Autocomplete
          label="Folder"
          description="Where it starts: this app's folder, or a project's, like ~/work/website."
          value={folder}
          onChange={setFolder}
          data={suggestions}
          filter={allWhenChosen(suggestions)}
          spellCheck={false}
          autoComplete="off"
        />
        {status.chats && (
          <TagsInput
            label="Also give it access to"
            description="Other folders claude may read and change. Type a path and press Enter."
            placeholder={addDirs.length ? undefined : "~/work/another-project"}
            value={addDirs}
            onChange={setAddDirs}
            data={suggestions.filter((item) => item !== folder.trim())}
            spellCheck={false}
            clearable
          />
        )}
        {status.chats && <AgentModelSelect value={model} onChange={setModel} />}
        {status.chats && (
          <Checkbox
            label="Trust this folder"
            description="claude asks whether you trust a folder the first time it runs there. Ticking this marks the folder (and the extra ones) as trusted in claude's own settings first, so it doesn't ask. Leave it off for a folder you haven't looked at: its settings and hooks would run unasked."
            checked={trust}
            onChange={(event) => setTrust(event.currentTarget.checked)}
          />
        )}
        <FormActions boxed={false}>
          {onCancel && (
            <Button variant="default" onClick={onCancel}>
              Cancel
            </Button>
          )}
          <Button type="submit" leftSection={<IconPlus size={16} />}>
            {status.chats ? "Start a new chat" : "Open a terminal"}
          </Button>
        </FormActions>

        {status.chats && (
          <>
            <Divider label="or resume an earlier chat in this folder" labelPosition="left" />
            {chats.isPending ? (
              <Stack gap={6}>
                <Skeleton h={40} />
                <Skeleton h={40} />
              </Stack>
            ) : earlier.length === 0 ? (
              <Text size="sm" c="dimmed">
                No earlier claude chats in this folder.
              </Text>
            ) : (
              <Stack gap={2}>
                {earlier.slice(0, 10).map((chat) => (
                  <button
                    key={chat.id}
                    type="button"
                    className={classes.item}
                    onClick={() => resume(chat)}
                    title={chat.title}
                  >
                    <Group gap="xs" wrap="nowrap" justify="space-between">
                      <Text size="sm" lineClamp={1}>
                        {chat.title}
                      </Text>
                      <Group gap={6} wrap="nowrap" style={{ flexShrink: 0 }}>
                        <Text size="xs" c="dimmed">
                          {fromNow(chat.updatedAt)}
                        </Text>
                        <IconPlayerPlay size={14} />
                      </Group>
                    </Group>
                  </button>
                ))}
              </Stack>
            )}
          </>
        )}
      </Stack>
    </div>
  );
}
