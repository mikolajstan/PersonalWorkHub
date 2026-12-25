import type { OptionsFilter } from "@mantine/core";

// The folders terminals ran in, and the extra folders claude got, kept in this browser as
// suggestions for the next new chat. Only folders a terminal really opened in are kept, as the
// real paths the server found, so a typo or a relative path never turns up as a suggestion.

const FOLDERS_KEY = "workhub.terminalFolders";
const MAX_FOLDERS = 10;

export function loadFolders(): string[] {
  try {
    const saved = JSON.parse(localStorage.getItem(FOLDERS_KEY) ?? "[]") as unknown;
    return Array.isArray(saved) ? saved.filter((item) => typeof item === "string") : [];
  } catch {
    return [];
  }
}

/** Puts these folders first, leaving out `except` (the terminal's usual folder). */
export function rememberFolders(folders: string[], except: string): void {
  const saved = loadFolders();
  const next = [...new Set([...folders, ...saved])]
    .filter((folder) => folder !== except)
    .slice(0, MAX_FOLDERS);
  if (next.join("\n") === saved.join("\n")) return;
  try {
    localStorage.setItem(FOLDERS_KEY, JSON.stringify(next));
  } catch {
    // Not kept: the suggestions just won't have them next time.
  }
}

/** The folders to suggest: the terminal's usual one, then those used before. */
export function folderSuggestions(usual: string): string[] {
  return [...new Set([usual, ...loadFolders()])];
}

/** Filters by what you typed, but shows every folder while the field holds one of them. */
export const allWhenChosen =
  (folders: string[]): OptionsFilter =>
  ({ options, search }) => {
    const typed = search.trim().toLowerCase();
    if (folders.some((folder) => folder.toLowerCase() === typed)) return options;
    return options.filter(
      (option) => "value" in option && option.value.toLowerCase().includes(typed),
    );
  };
