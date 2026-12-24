export type IssnCandidate = { kind: "valid"; issn: string } | { kind: "invalid"; raw: string } | { kind: "none" };

const ISSN_PREFIX = String.raw`(?:(?:e-?)?issn\s*[:\-]?\s*)?`;
// A complete ISSN may join the two halves with a hyphen, dash, or whitespace ("1234 5678").
const FULL_ISSN_BODY = String.raw`(\d{4})[-\s\u2013\u2014]?(\d{3}[\dXx])`;
const FULL_ISSN_PATTERN = new RegExp(String.raw`^\s*${ISSN_PREFIX}${FULL_ISSN_BODY}\s*$`, "i");
// Inside larger text, only a hyphen/dash or nothing may join the halves: whitespace could merge two adjacent numbers.
const EMBEDDED_ISSN_SOURCE = String.raw`${ISSN_PREFIX}(\d{4})[-\u2013\u2014]?(\d{3}[\dXx])`;

function computeCheckCharacter(firstSeven: string): string {
  let sum = 0;
  for (let index = 0; index < 7; index += 1) {
    const digit = Number(firstSeven.charAt(index));
    sum += digit * (8 - index);
  }
  const check = (11 - (sum % 11)) % 11;
  return check === 10 ? "X" : String(check);
}

function candidateFromGroups(first: string, last: string): IssnCandidate {
  const suffix = last.toUpperCase();
  const formatted = `${first}-${suffix}`;
  if (computeCheckCharacter(`${first}${suffix.slice(0, 3)}`) === suffix.charAt(3)) {
    return { kind: "valid", issn: formatted };
  }
  return { kind: "invalid", raw: formatted };
}

function isAsciiAlphanumeric(character: string): boolean {
  return /^[0-9A-Za-z]$/.test(character);
}

/** Matches a complete ISSN, with an optional "ISSN", "eISSN", or "e-ISSN" prefix. */
export function parseIssnInput(text: string): IssnCandidate {
  const match = FULL_ISSN_PATTERN.exec(text);
  if (!match) return { kind: "none" };
  const first = match[1];
  const last = match[2];
  if (first === undefined || last === undefined) return { kind: "none" };
  return candidateFromGroups(first, last);
}

/**
 * Finds the first valid ISSN in arbitrary text, such as "ISSN: 1678-4464".
 * The whole text is checked first so that "0102 311X" is accepted when it is
 * the only content. Inside larger text, candidates are tried at every character
 * boundary, so an earlier number with a bad check digit never hides a later ISSN.
 */
export function extractIssn(text: string): IssnCandidate {
  const direct = parseIssnInput(text);
  if (direct.kind !== "none") return direct;

  const pattern = new RegExp(EMBEDDED_ISSN_SOURCE, "iy");
  let firstInvalid: string | null = null;

  for (let index = 0; index < text.length; index += 1) {
    const previous = index > 0 ? text.charAt(index - 1) : "";
    if (previous !== "" && isAsciiAlphanumeric(previous)) continue;

    pattern.lastIndex = index;
    const match = pattern.exec(text);
    if (!match) continue;

    const next = text.charAt(index + match[0].length);
    if (next !== "" && isAsciiAlphanumeric(next)) continue;

    const first = match[1];
    const last = match[2];
    if (first === undefined || last === undefined) continue;

    const candidate = candidateFromGroups(first, last);
    if (candidate.kind === "valid") return candidate;
    if (candidate.kind === "invalid" && firstInvalid === null) firstInvalid = candidate.raw;
  }

  return firstInvalid === null ? { kind: "none" } : { kind: "invalid", raw: firstInvalid };
}

/** Decides whether search bar text is an ISSN lookup or a title search. */
export function parseIssnQuery(text: string): IssnCandidate {
  const direct = parseIssnInput(text);
  if (direct.kind !== "none") return direct;
  const extracted = extractIssn(text);
  return extracted.kind === "valid" ? extracted : { kind: "none" };
}

export function isValidIssn(text: string): boolean {
  return parseIssnInput(text).kind === "valid";
}
