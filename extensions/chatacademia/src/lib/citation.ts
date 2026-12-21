import type { Paper } from "./types";

export const CITATION_STYLES = ["apa", "mla", "chicago", "harvard", "ieee", "vancouver", "bibtex", "ris"] as const;
export type CitationStyle = (typeof CITATION_STYLES)[number];

export const CITATION_STYLE_NAMES: Record<CitationStyle, string> = {
  apa: "APA 7",
  mla: "MLA 9",
  chicago: "Chicago",
  harvard: "Harvard",
  ieee: "IEEE",
  vancouver: "Vancouver",
  bibtex: "BibTeX",
  ris: "RIS",
};

type CitablePaper = Pick<Paper, "title" | "authors" | "year" | "doi" | "url">;

type Name = { family: string; given: string[] };

// PubMed records arrive family name first, ended by a dot: "Doe. Jane" or
// "Doe. J Q". Only PubMed names are read this way, so an abbreviated given
// name from another source ("Md. Abdul Rahman") stays as it is.
const FAMILY_FIRST = /^([^\s.,]{2,})\. (.+)$/;

export function readableAuthors(authors: string[], provider: string): string[] {
  if (provider !== "pubmed") return authors;
  return authors.map((raw) => {
    const name = raw.replace(/\s+/g, " ").trim();
    const match = FAMILY_FIRST.exec(name);
    return match ? `${match[2]} ${match[1]}` : name;
  });
}

// "Jane Q. Doe", "Doe, Jane Q." and "Doe JQ" all become { family: "Doe", given: ["Jane", "Q."] }.
export function parseName(raw: string): Name {
  const name = raw.replace(/\s+/g, " ").trim();
  if (name.includes(",")) {
    const [family, given = ""] = name.split(",", 2).map((part) => part.trim());
    return { family, given: given.split(" ").filter(Boolean) };
  }
  const parts = name.split(" ").filter(Boolean);
  if (parts.length === 1) return { family: parts[0], given: [] };
  const last = parts[parts.length - 1];
  // PubMed style "Doe JQ": initials last.
  if (/^[A-Z]{1,3}$/.test(last) && parts.length === 2) return { family: parts[0], given: last.split("") };
  return { family: last, given: parts.slice(0, -1) };
}

function initials(given: string[], separator = " "): string {
  return given
    .flatMap((part) => part.split("-").map((piece) => piece.replace(/\./g, "")))
    .filter(Boolean)
    .map((piece) => `${piece[0].toUpperCase()}.`)
    .join(separator);
}

function compactInitials(given: string[]): string {
  return given
    .flatMap((part) => part.split(/[-\s]/))
    .map((piece) => piece.replace(/\./g, ""))
    .filter(Boolean)
    .map((piece) => piece[0].toUpperCase())
    .join("");
}

function joinList(items: string[], conjunction: string, serialComma = true): string {
  if (items.length <= 1) return items.join("");
  if (items.length === 2) return `${items[0]} ${conjunction} ${items[1]}`;
  return `${items.slice(0, -1).join(", ")}${serialComma ? "," : ""} ${conjunction} ${items[items.length - 1]}`;
}

function sentenceEnd(text: string): string {
  const trimmed = text.trim();
  return /[.?!]$/.test(trimmed) ? trimmed : `${trimmed}.`;
}

export function doiUrl(doi: string): string {
  return `https://doi.org/${doi.replace(/^https?:\/\/(dx\.)?doi\.org\//i, "")}`;
}

function link(paper: CitablePaper): string {
  return paper.doi ? doiUrl(paper.doi) : paper.url;
}

function apaAuthors(names: Name[]): string {
  const formatted = names.map((name) => [name.family, initials(name.given)].filter(Boolean).join(", "));
  if (formatted.length === 0) return "";
  if (formatted.length === 1) return formatted[0];
  if (formatted.length <= 20) return `${formatted.slice(0, -1).join(", ")}, & ${formatted[formatted.length - 1]}`;
  return `${formatted.slice(0, 19).join(", ")}, ... ${formatted[formatted.length - 1]}`;
}

function harvardAuthors(names: Name[]): string {
  const formatted = names.map((name) => [name.family, initials(name.given, "")].filter(Boolean).join(", "));
  if (formatted.length > 3) return `${formatted[0]} et al.`;
  return joinList(formatted, "and", false);
}

function mlaAuthors(names: Name[]): string {
  if (names.length === 0) return "";
  const first = [names[0].family, names[0].given.join(" ")].filter(Boolean).join(", ");
  if (names.length === 1) return first;
  if (names.length === 2) return `${first}, and ${[...names[1].given, names[1].family].join(" ")}`;
  return `${first}, et al.`;
}

function chicagoAuthors(names: Name[]): string {
  if (names.length === 0) return "";
  const first = [names[0].family, names[0].given.join(" ")].filter(Boolean).join(", ");
  const rest = names.slice(1, 10).map((name) => [...name.given, name.family].join(" "));
  if (names.length > 10)
    return `${[first, ...names.slice(1, 7).map((name) => [...name.given, name.family].join(" "))].join(", ")}, et al.`;
  return joinList([first, ...rest], "and");
}

function ieeeAuthors(names: Name[]): string {
  const formatted = names.map((name) => [initials(name.given), name.family].filter(Boolean).join(" "));
  if (formatted.length > 6) return `${formatted[0]} et al.`;
  return joinList(formatted, "and");
}

function vancouverAuthors(names: Name[]): string {
  const formatted = names.map((name) => [name.family, compactInitials(name.given)].filter(Boolean).join(" "));
  if (formatted.length > 6) return `${formatted.slice(0, 6).join(", ")}, et al`;
  return formatted.join(", ");
}

export function citationKey(paper: CitablePaper): string {
  const family = paper.authors[0] ? parseName(paper.authors[0]).family : "anon";
  const word = paper.title.split(/\s+/).find((part) => part.replace(/[^A-Za-z]/g, "").length > 3) ?? "paper";
  const clean = (text: string) => text.normalize("NFKD").replace(/[^A-Za-z0-9]/g, "");
  return `${clean(family).toLowerCase()}${paper.year ?? ""}${clean(word).toLowerCase()}`;
}

// Citation keys for a list of papers, unique across the list: papers that
// would share a key get a deterministic letter suffix in list order
// (doe2020effectsa, doe2020effectsb), like BibTeX managers do.
export function uniqueCitationKeys(papers: CitablePaper[]): string[] {
  const keys = papers.map(citationKey);
  const counts = new Map<string, number>();
  for (const key of keys) counts.set(key, (counts.get(key) ?? 0) + 1);
  const taken = new Set(keys.filter((key) => counts.get(key) === 1));
  const next = new Map<string, number>();
  return keys.map((key) => {
    if (counts.get(key) === 1) return key;
    let index = next.get(key) ?? 0;
    let candidate: string;
    do {
      candidate = `${key}${letterSuffix(index)}`;
      index += 1;
    } while (taken.has(candidate));
    next.set(key, index);
    taken.add(candidate);
    return candidate;
  });
}

// 0 -> a, 25 -> z, 26 -> aa, ...
function letterSuffix(index: number): string {
  let suffix = "";
  let value = index + 1;
  while (value > 0) {
    value -= 1;
    suffix = String.fromCharCode(97 + (value % 26)) + suffix;
    value = Math.floor(value / 26);
  }
  return suffix;
}

// A bibliography of several papers; BibTeX entries get unique keys.
export function formatBibliography(papers: CitablePaper[], style: CitationStyle): string {
  const keys = style === "bibtex" ? uniqueCitationKeys(papers) : [];
  return papers
    .map((paper, index) => formatCitation(paper, style, keys[index]))
    .join(style === "bibtex" || style === "ris" ? "\n\n" : "\n");
}

function bibtexEscape(text: string): string {
  return text.replace(/([{}&%$#_])/g, "\\$1");
}

export function formatCitation(paper: CitablePaper, style: CitationStyle, key?: string): string {
  const names = paper.authors.map(parseName);
  const year = paper.year ? String(paper.year) : "n.d.";
  const title = paper.title.trim();
  const url = link(paper);
  switch (style) {
    case "apa": {
      const authors = apaAuthors(names);
      return `${authors ? `${sentenceEnd(authors)} ` : ""}(${year}). ${sentenceEnd(title)} ${url}`;
    }
    case "mla": {
      const authors = mlaAuthors(names);
      return `${authors ? `${sentenceEnd(authors)} ` : ""}"${sentenceEnd(title)}" ${paper.year ?? "n.d."}, ${url.replace(/^https?:\/\//, "")}.`;
    }
    case "chicago": {
      const authors = chicagoAuthors(names);
      return `${authors ? `${sentenceEnd(authors)} ` : ""}${year}. "${sentenceEnd(title)}" ${url}.`;
    }
    case "harvard": {
      const authors = harvardAuthors(names);
      return `${authors ? `${authors} ` : ""}(${year}) '${title}'. Available at: ${url}.`;
    }
    case "ieee": {
      const authors = ieeeAuthors(names);
      return `${authors ? `${authors}, ` : ""}"${title}," ${year}, ${paper.doi ? `doi: ${paper.doi}` : url}.`;
    }
    case "vancouver": {
      const authors = vancouverAuthors(names);
      return `${authors ? `${authors}. ` : ""}${sentenceEnd(title)} ${year}. ${paper.doi ? `doi:${paper.doi}` : `Available from: ${url}`}`;
    }
    case "bibtex": {
      const fields = [
        `  title = {${bibtexEscape(title)}}`,
        paper.authors.length ? `  author = {${paper.authors.map(bibtexEscape).join(" and ")}}` : undefined,
        paper.year ? `  year = {${paper.year}}` : undefined,
        paper.doi ? `  doi = {${paper.doi}}` : undefined,
        `  url = {${url}}`,
      ].filter(Boolean);
      return `@article{${key ?? citationKey(paper)},\n${fields.join(",\n")}\n}`;
    }
    case "ris": {
      const lines = [
        "TY  - JOUR",
        `TI  - ${title}`,
        ...paper.authors.map((author) => `AU  - ${author}`),
        paper.year ? `PY  - ${paper.year}` : undefined,
        paper.doi ? `DO  - ${paper.doi}` : undefined,
        `UR  - ${url}`,
        "ER  - ",
      ].filter(Boolean);
      return lines.join("\n");
    }
  }
}

// In-text citation, e.g. (Doe & Roe, 2020) or (Doe et al., 2020).
export function formatInTextCitation(paper: CitablePaper): string {
  const names = paper.authors.map((author) => parseName(author).family);
  const year = paper.year ?? "n.d.";
  if (names.length === 0) return `("${paper.title.slice(0, 40)}", ${year})`;
  if (names.length === 1) return `(${names[0]}, ${year})`;
  if (names.length === 2) return `(${names[0]} & ${names[1]}, ${year})`;
  return `(${names[0]} et al., ${year})`;
}
