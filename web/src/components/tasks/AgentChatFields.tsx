import { Autocomplete, Checkbox, TagsInput } from "@mantine/core";
import type { AgentModel } from "@workhub/shared";
import { useState, type ReactNode } from "react";
import { useTerminalStatus } from "../../api/terminal";
import { AgentModelSelect } from "../../terminal/AgentModelSelect";
import { allWhenChosen, folderSuggestions } from "../../terminal/folders";
import type { OpenOptions } from "../../terminal/useTerminals";

/** Where a new chat starts, and with what. */
export interface AgentChat {
  folder: string;
  addDirs: string[];
  model: AgentModel | undefined;
  trust: boolean;
}

export const NEW_AGENT_CHAT: AgentChat = {
  folder: "",
  addDirs: [],
  model: undefined,
  trust: false,
};

/** The same as the terminal takes it, without what was left empty. */
export function agentChatOptions({ folder, addDirs, model, trust }: AgentChat): OpenOptions {
  return {
    ...(folder.trim() ? { folder: folder.trim() } : {}),
    ...(addDirs.length ? { addDirs } : {}),
    ...(model ? { model } : {}),
    ...(trust ? { trust } : {}),
  };
}

/** The fields of a new chat an agent gets: its folder, the other folders, the model and trust. */
export function AgentChatFields({
  value,
  onChange,
  defaultFolder,
  folderHint,
}: {
  value: AgentChat;
  onChange: (value: AgentChat) => void;
  /** The folder it starts in when none is typed. */
  defaultFolder: string;
  folderHint: ReactNode;
}) {
  const usual = useTerminalStatus().data?.folder;
  const [suggestions] = useState(() => (usual ? folderSuggestions(usual) : []));
  const change = (changes: Partial<AgentChat>) => onChange({ ...value, ...changes });
  return (
    <>
      <Autocomplete
        label="Folder"
        description={folderHint}
        placeholder={defaultFolder}
        value={value.folder}
        onChange={(folder) => change({ folder })}
        data={suggestions}
        filter={allWhenChosen(suggestions)}
        spellCheck={false}
        autoComplete="off"
      />
      <TagsInput
        label="Also give it access to"
        description="Other folders the agent may read and change. Type a path and press Enter."
        placeholder={value.addDirs.length ? undefined : "~/work/another-project"}
        value={value.addDirs}
        onChange={(addDirs) => change({ addDirs })}
        data={suggestions.filter((item) => item !== value.folder.trim())}
        spellCheck={false}
        clearable
      />
      <AgentModelSelect value={value.model} onChange={(model) => change({ model })} />
      <Checkbox
        label="Trust this folder"
        description="claude asks whether you trust a folder the first time it runs there. Ticking this marks the folder (and the extra ones) as trusted in claude's own settings first, so it doesn't ask. Leave it off for a folder you haven't looked at: its settings and hooks would run unasked."
        checked={value.trust}
        onChange={(event) => change({ trust: event.currentTarget.checked })}
      />
    </>
  );
}
