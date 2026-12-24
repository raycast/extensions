export type IssnCandidate = { kind: "valid"; issn: string } | { kind: "invalid"; raw: string } | { kind: "none" };

const ISSN_LABEL = String.raw`(?:e-?)?issn(?:\s*[:-])?\s*`;
// A complete ISSN may join the two halves with a hyphen, dash, or whitespace ("1234 5678").
const FULL_ISSN_BODY = String.raw`(\d{4})[-\s\u2013\u2014]?(\d{3}[\dXx])`;
const FULL_ISSN_PATTERN = new RegExp(String.raw`^\s*(?:${ISSN_LABEL})?${FULL_ISSN_BODY}\s*$`, "i");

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
 * Spaced halves require a label unless the entire selection is an ISSN.
 * Try overlapping candidates so a bad check digit never hides a later ISSN.
 */
export function extractIssn(text: string): IssnCandidate {
  const direct = parseIssnInput(text);
  if (direct.kind !== "none") return direct;

  const standard = new RegExp(String.raw`(?:${ISSN_LABEL})?(\d{4})[-\u2013\u2014]?(\d{3}[\dXx])`, "iy");
  // In "ISSN: 2020 0102-311X", even "2020 0102" passes the checksum. Keep the hyphenated ISSN intact.
  const spaced = new RegExp(String.raw`${ISSN_LABEL}(\d{4})\s(\d{3}[\dXx])(?![-\u2013\u2014]\d{3}[\dXx])`, "iy");
  let firstInvalid: string | null = null;

  for (let index = 0; index < text.length; index += 1) {
    const previous = index > 0 ? text.charAt(index - 1) : "";
    if (previous !== "" && isAsciiAlphanumeric(previous)) continue;

    standard.lastIndex = spaced.lastIndex = index;
    const match = standard.exec(text) ?? spaced.exec(text);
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
