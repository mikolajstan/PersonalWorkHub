// Key combinations as text, such as "Mod+K", "Shift+T" or "/". Mod is Cmd on a Mac and Ctrl
// elsewhere, so one stored combination works on both; on a Mac a real Ctrl is "Ctrl".

export const IS_MAC = /Mac|iPhone|iPad/.test(navigator.platform);

const MODIFIER_KEYS = ["Shift", "Control", "Alt", "Meta", "AltGraph", "CapsLock", "OS", "Dead"];

/** Physical keys whose character depends on Shift or Option, so they're named by their place. */
const CODE_KEYS: Record<string, string> = {
  Slash: "/",
  Backslash: "\\",
  Comma: ",",
  Period: ".",
  Semicolon: ";",
  Quote: "'",
  BracketLeft: "[",
  BracketRight: "]",
  Minus: "-",
  Equal: "=",
  Backquote: "`",
  Space: "Space",
};

/** The parts of a keyboard event a combination is made of. */
export type KeyPress = Pick<
  KeyboardEvent,
  "key" | "code" | "shiftKey" | "ctrlKey" | "altKey" | "metaKey"
>;

/** Shift, Option and the like, which are only part of a combination. */
export const isModifier = (key: string) => key !== "Dead" && MODIFIER_KEYS.includes(key);

function keyName({ key, code }: KeyPress): string | null {
  if (/^[a-z0-9]$/i.test(key)) return key.toUpperCase();
  // Arrows, Enter, Escape, F1 and the like.
  if (key.length > 1 && !MODIFIER_KEYS.includes(key)) return key;
  const letter = /^(?:Key|Digit)([A-Z0-9])$/.exec(code);
  if (letter) return letter[1]!;
  if (CODE_KEYS[code]) return CODE_KEYS[code];
  return key.length === 1 ? key : null;
}

/** The combination a key press makes, or null for a modifier on its own. */
export function eventCombo(event: KeyPress, isMac = IS_MAC): string | null {
  if (isModifier(event.key)) return null;
  // The Windows key belongs to the system.
  if (!isMac && event.metaKey) return null;
  const key = keyName(event);
  if (!key) return null;
  const parts: string[] = [];
  if (isMac ? event.metaKey : event.ctrlKey) parts.push("Mod");
  if (isMac && event.ctrlKey) parts.push("Ctrl");
  if (event.altKey) parts.push("Alt");
  if (event.shiftKey) parts.push("Shift");
  return [...parts, key].join("+");
}

/**
 * A combination as this computer's presses are named. "Ctrl" means the Ctrl key, which off a Mac
 * is what Mod is. It only ever comes first, or right after Mod.
 */
export function localCombo(combo: string, isMac = IS_MAC): string {
  return isMac ? combo : combo.replace(/^(Mod\+)?Ctrl\+/, "Mod+");
}

/**
 * The symbol a press types, for keyboards where it takes Shift and a digit: "/" is Shift+7 on a
 * German one. Null for letters and digits, and with Ctrl, Alt or Meta held.
 */
export function typedCharacter({ key, ctrlKey, altKey, metaKey }: KeyPress): string | null {
  if (ctrlKey || altKey || metaKey) return null;
  return /^[^\p{L}\p{N}\s]$/u.test(key) ? key : null;
}

/** The key of a combination, without its modifiers. */
export const comboKey = (combo: string) => combo.split("+").pop()!;

const KEY_WORDS: Record<string, string> = {
  Escape: "Esc",
  ArrowUp: "↑",
  ArrowDown: "↓",
  ArrowLeft: "←",
  ArrowRight: "→",
};

/** A combination as the words to show, one per key: ["Cmd", "K"]. */
export function comboParts(combo: string, isMac = IS_MAC): string[] {
  return combo.split("+").map((part) => {
    if (part === "Mod") return isMac ? "Cmd" : "Ctrl";
    if (part === "Alt") return isMac ? "Option" : "Alt";
    return KEY_WORDS[part] ?? part;
  });
}
