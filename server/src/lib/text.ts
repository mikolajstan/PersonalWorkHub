/**
 * Turns text that is empty or only spaces into null, so "no domain" is always stored the
 * same way. null and undefined pass through: undefined means "not sent, don't change it".
 */
export function blankToNull<T extends string | null | undefined>(value: T): T | null {
  if (typeof value === "string" && value.trim() === "") return null;
  return value;
}

/** Escapes %, _ and \ so user text can be used inside a SQL LIKE pattern. */
export function escapeLike(text: string): string {
  return text.replace(/[\\%_]/g, (char) => `\\${char}`);
}
