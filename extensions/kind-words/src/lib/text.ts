export function cleanName(name: string | undefined): string {
  return (name ?? "").trim().replace(/[\s,.;:!]+$/, "");
}

/** Words that are only capitalized because they open a sentence. Anything else might be a name, like Friday or Raycast. */
const OPENER =
  /^(A|All|An|Before|Every|Everyone|Everything|Good|Great|Happy|He|Her|His|How|If|It|It's|Many|My|Nice|No|Nobody|One|Our|Quick|Sending|She|Something|Thank|Thanks|That|The|Their|There|These|They|This|Those|We|Welcome|Well|What|When|You|Wishing|Working|You're|Your)(?=[\s,.-]|$)/;

/** For text that moves into the middle of a sentence. */
export function lowerOpener(text: string): string {
  return OPENER.test(text.replace("’", "'")) ? text[0].toLowerCase() + text.slice(1) : text;
}

/** Capitalizes an ordinary first word. "iOS" and "macOS" already carry their own capitals. */
export function capitalize(text: string): string {
  return /^[a-z]+(?![A-Za-z])/.test(text) ? text[0].toUpperCase() + text.slice(1) : text;
}

/** "Sam" + "Thanks for the notes." → "Sam, thanks for the notes." */
export function addressTo(name: string | undefined, text: string): string {
  const who = cleanName(name);
  return who ? `${who}, ${lowerOpener(text)}` : text;
}

/**
 * Moves the greeting of a note that someone wrote for `from` over to `to`: "Hi Sam, thanks." → "Hi Lee, thanks."
 * With no `to`, the name comes off. A note that opens any other way is returned as it is.
 */
export function regreet(text: string, from: string | undefined, to: string | undefined): string {
  const before = cleanName(from);
  const who = cleanName(to);
  const [opener] = /^\s*(?:(?:hi|hey|hello|dear)\s+)?/i.exec(text) ?? [""];
  const rest = text.slice(opener.length);
  const after = rest.slice(before.length);
  if (!before || before === who || !rest.toLowerCase().startsWith(before.toLowerCase()) || !/^\s*[,:!\n]/.test(after))
    return text;

  if (who) return opener + who + after;
  if (opener.trim() && !/dear/i.test(opener)) return opener.trimEnd() + after;
  const body = after.replace(/^\s*[,:!]?\s*/, "");
  return opener.replace(/dear\s+$/i, "") + capitalize(body);
}

/** Whether the text opens by greeting `name`. */
export function greets(text: string, name: string): boolean {
  return regreet(text, name, "") !== text;
}

/** Whether `name` appears as words of its own, so "Al" isn't found in "Always". */
export function mentions(text: string, name: string): boolean {
  const words = (value: string) =>
    ` ${value
      .toLowerCase()
      .replace(/[^\p{L}\p{N}]+/gu, " ")
      .trim()} `;
  return words(text).includes(words(name));
}
