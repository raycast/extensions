import { getTotpCode } from "./totp";

/** An entry as read from the XML, with its fields by key, before its placeholders are resolved */
interface RawEntry {
  uuid: string;
  fields: Map<string, string>;
}

/** Fields that can be referenced, by their letter in `{REF:<field>@<search in>:<text>}` */
const FIELD_KEYS: Record<string, string> = { t: "Title", u: "UserName", p: "Password", a: "URL", n: "Notes" };

/** Same limit as KeePassXC, which also stops circular references */
const MAXIMUM_DEPTH = 10;

/**
 * Replaces the `{TOTP}` placeholder with the current TOTP code
 *
 * The code changes over time, so it is generated when the value is used
 * instead of when the entries are parsed
 *
 * @param text - The text containing the placeholder
 * @param totpUrl - The TOTP URL of the entry
 * @returns The text with the code, or unchanged if there is no valid TOTP URL
 */
const fillTotp = (text: string, totpUrl: string): string => {
  if (!totpUrl || !text.includes("{TOTP}")) return text;
  try {
    return text.replaceAll("{TOTP}", getTotpCode(totpUrl));
  } catch {
    return text;
  }
};

/**
 * Resolves the placeholders of a text as KeePassXC does
 *
 * `{TITLE}`, `{USERNAME}`, `{PASSWORD}`, `{URL}` and `{NOTES}` are replaced with
 * the field of the entry. `{REF:<field>@<search in>:<text>}` is replaced with the
 * field of the first entry whose field (or hex UUID for `I`) equals the text, or
 * with an empty string if there is none. Other placeholders are kept
 *
 * @param text - The text to resolve
 * @param entry - The entry the text belongs to
 * @param entries - All the entries of the database, in which references are searched
 * @param depth - The remaining depth of nested placeholders
 * @returns The resolved text
 */
const resolvePlaceholders = (text: string, entry: RawEntry, entries: RawEntry[], depth = MAXIMUM_DEPTH): string => {
  if (depth <= 0) return text;
  return text.replace(/\{([^{}]+)\}/g, (placeholder, name: string) => {
    const key = Object.values(FIELD_KEYS).find((key) => key.toUpperCase() === name.toUpperCase());
    if (key) return resolvePlaceholders(entry.fields.get(key) ?? "", entry, entries, depth - 1);
    const reference = name.match(/^REF:([TUPAN])@([TUPANI]):(.+)$/i);
    if (!reference) return placeholder;
    const [, wanted, searchIn, searchText] = reference;
    // `I` isn't a field: the entry is then searched by its UUID
    const searchKey = FIELD_KEYS[searchIn.toLowerCase()];
    const target = entries.find((candidate) =>
      searchKey ? candidate.fields.get(searchKey) === searchText : candidate.uuid === searchText.toLowerCase(),
    );
    if (!target) return "";
    return resolvePlaceholders(target.fields.get(FIELD_KEYS[wanted.toLowerCase()]) ?? "", target, entries, depth - 1);
  });
};

export type { RawEntry };
export { fillTotp, resolvePlaceholders };
