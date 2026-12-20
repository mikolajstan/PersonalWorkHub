// The task search (q in GET /api/tasks): what the words someone typed mean.

/** One word of a search: matched as text, and, when it's a date, as a date too. */
export interface SearchTerm {
  /** The word as typed, matched anywhere in the task's texts. */
  text: string;
  /** The word as a task number, for "42" or "#42". */
  id?: number;
  /** A date written another way, as it's stored: "2026-12-15", or "-12-15" for any year. */
  date?: string;
}

const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];

const pad = (n: number) => String(n).padStart(2, "0");

/** "15", "12", "2026" -> "2026-12-15"; no year -> "-12-15". Null when it isn't a real date. */
function isoDate(day: number, month: number, year?: number): string | null {
  if (month < 1 || month > 12 || day < 1 || day > 31) return null;
  return `${year ?? ""}-${pad(month)}-${pad(day)}`;
}

/**
 * Splits a search into words, each of which a task must match somewhere. A date written as the
 * app shows it ("15 Dec", "15 Dec 2026") or with dots ("15.12", "15.12.2026") becomes one term,
 * with the date as it's stored. Dates written the stored way ("2026-12-15", "12-15") need nothing
 * more: they match as text.
 */
export function searchTerms(q: string): SearchTerm[] {
  const terms: SearchTerm[] = [];
  // "15 Dec 2026" and "15 Dec" are three and two words: take them out first.
  const rest = q.replace(
    /(?<!\S)(\d{1,2})\s+([a-z]{3,9})(?:\s+(\d{4}))?(?!\S)/gi,
    (phrase, day: string, monthName: string, year?: string) => {
      const month = MONTHS.indexOf(monthName.slice(0, 3).toLowerCase()) + 1;
      const date = month > 0 && isoDate(Number(day), month, year ? Number(year) : undefined);
      if (!date) return phrase;
      terms.push({ text: phrase.replace(/\s+/g, " "), date });
      return " ";
    },
  );

  for (const word of rest.split(/\s+/).filter(Boolean)) {
    const term: SearchTerm = { text: word };
    const number = /^#?(\d{1,9})$/.exec(word);
    if (number) term.id = Number(number[1]);
    const dotted = /^(\d{1,2})\.(\d{1,2})\.?(\d{4})?$/.exec(word);
    if (dotted) {
      const date = isoDate(
        Number(dotted[1]),
        Number(dotted[2]),
        dotted[3] ? Number(dotted[3]) : undefined,
      );
      if (date) term.date = date;
    }
    terms.push(term);
  }
  return terms;
}
