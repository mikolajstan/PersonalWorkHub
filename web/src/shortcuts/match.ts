/** Lower case without diacritics, so "lodz" finds "Łódź". */
const plain = (text: string) =>
  text
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase()
    // The Polish ł isn't an l with a mark, as far as Unicode goes.
    .replaceAll("ł", "l");

/** Every word typed is somewhere in the text. */
export function matchesAll(text: string, words: string[]): boolean {
  const haystack = plain(text);
  return words.every((word) => haystack.includes(plain(word)));
}
