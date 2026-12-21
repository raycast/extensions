export function cleanName(name: string | undefined): string {
  return (name ?? "").trim().replace(/[\s,.;:!]+$/, "");
}

/**
 * Addresses a line to someone: "Sam" + "Thanks for the notes." → "Sam, thanks for the notes."
 * The first letter is lowered only for an ordinary capitalized word, so "I", "I'm" and acronyms like "PR" keep their case.
 */
export function addressTo(name: string | undefined, text: string): string {
  const who = cleanName(name);
  if (!who) return text;
  const lowered = /^[A-Z][a-z]/.test(text) ? text[0].toLowerCase() + text.slice(1) : text;
  return `${who}, ${lowered}`;
}

/** A greeting the note is owed: To is empty, and the next name typed goes in front of it. */
export interface OwedGreeting {
  /** The note's first word. If the sender has changed it since, the opening is theirs and no greeting is added. */
  first: string;
  /** Whether the first letter was only a capital because it opened the note. */
  lower: boolean;
}

const firstWord = (text: string) => text.trimStart().split(/\s/, 1)[0];

/** For wording that was written without a name, because To was empty. */
export function owedGreeting(text: string): OwedGreeting {
  return { first: firstWord(text), lower: /^[A-Z][a-z]/.test(text.trimStart()) };
}

/** Carries an owed greeting over to a rewrite of the note. A sender who had changed the opening stays without one. */
export function owedAfterRewrite(
  owed: OwedGreeting | undefined,
  before: string,
  after: string,
): OwedGreeting | undefined {
  if (!owed || firstWord(before) !== owed.first) return undefined;
  return firstWord(after) === owed.first ? owed : owedGreeting(after);
}

/**
 * Moves an edited note to a new name when the sender changes who it's to: "Sam, thanks." → "Lee, thanks."
 * Clearing To takes the greeting off and leaves it owed, so the next name typed puts it back.
 * A note that opens any other way is the sender's own wording and is left alone.
 */
export function readdress(
  note: string,
  from: string | undefined,
  to: string | undefined,
  owed?: OwedGreeting,
): { note: string; owed?: OwedGreeting } {
  const before = cleanName(from);
  const who = cleanName(to);
  const body = note.trimStart();
  const space = note.slice(0, note.length - body.length);

  if (!before) {
    if (!body || !owed || firstWord(body) !== owed.first) return { note };
    if (!who) return { note, owed };
    const rest = owed.lower ? body.charAt(0).toLowerCase() + body.slice(1) : body;
    return { note: `${space}${who}, ${rest}` };
  }

  if (!body.startsWith(`${before}, `)) return { note };
  const rest = body.slice(before.length + 2);
  if (who) return { note: `${space}${who}, ${rest}` };
  const opened = rest.charAt(0).toUpperCase() + rest.slice(1);
  return { note: space + opened, owed: { first: firstWord(opened), lower: opened !== rest } };
}
