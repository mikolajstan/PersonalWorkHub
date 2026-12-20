import type { PassportField } from "@workhub/shared";

/** The part of a client or a project that quick links are made from. */
interface HasPassport {
  domain: string | null;
  passportFields: PassportField[];
}

/** One button in the task panel's row of quick links. */
export interface QuickLink {
  /** What the button says: the domain itself, or the passport line's label. */
  label: string;
  /** The full address, shown as the button's tooltip and opened in a new tab. */
  url: string;
  /** Picks the icon: a code host (GitHub, GitLab) gets its own, anything else a generic one. */
  kind: "domain" | "github" | "gitlab" | "web";
}

/** A web address typed into a passport line: with http(s)://, or starting with www. */
const WEB_ADDRESS = /^(https?:\/\/|www\.)\S+$/i;

/** Gives a bare address ("www.example.com") the scheme it needs to open as a link. */
const withScheme = (address: string) =>
  /^https?:\/\//i.test(address) ? address : `https://${address}`;

function kindOf(url: string): QuickLink["kind"] {
  try {
    const host = new URL(url).hostname.replace(/^www\./, "");
    if (host === "github.com") return "github";
    if (host === "gitlab.com") return "gitlab";
  } catch {
    // Not a valid address after all: it just gets the generic icon.
  }
  return "web";
}

/** The links of one passport: its domain first, then every line whose value is a web address. */
function linksOf(passport: HasPassport): QuickLink[] {
  const links: QuickLink[] = [];
  const domain = passport.domain?.trim();
  if (domain) {
    // Shown as typed, without the scheme, so "https://example.com" reads "example.com".
    links.push({
      label: domain.replace(/^https?:\/\//i, "").replace(/\/$/, ""),
      url: withScheme(domain),
      kind: "domain",
    });
  }
  for (const field of passport.passportFields) {
    const value = field.value.trim();
    if (!WEB_ADDRESS.test(value)) continue; // "Hosting: OVH" is information, not a link
    const url = withScheme(value);
    links.push({ label: field.label, url, kind: kindOf(url) });
  }
  return links;
}

/**
 * The quick links of a task: those of its project first, then those of its client. The same
 * address is only listed once (the project's wins), so a domain both have shows a single button.
 */
export function quickLinks(
  client: HasPassport | null | undefined,
  project: HasPassport | null | undefined,
): QuickLink[] {
  const seen = new Set<string>();
  const result: QuickLink[] = [];
  for (const passport of [project, client]) {
    if (!passport) continue;
    for (const link of linksOf(passport)) {
      if (seen.has(link.url)) continue;
      seen.add(link.url);
      result.push(link);
    }
  }
  return result;
}
