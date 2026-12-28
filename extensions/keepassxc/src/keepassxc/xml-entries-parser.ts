import { type RawEntry, resolvePlaceholders } from "./placeholder-processor";

/** An entry of a database, with its placeholders resolved (except `{TOTP}`) */
interface Entry {
  /** The UUID, in hex */
  uuid: string;
  /** The path of the group, empty for the root group */
  group: string;
  title: string;
  username: string;
  password: string;
  url: string;
  notes: string;
  /** The `otpauth://` URL, empty if there is no TOTP */
  totpUrl: string;
  /** The ISO date the entry expires on, empty if it never expires */
  expiryTime: string;
}

/** A group of a database */
interface Group {
  /** The path of the group, empty for the root group */
  path: string;
  /** The titles of its entries */
  titles: string[];
}

/** An element of the XML, with its text and child elements */
interface XmlNode {
  name: string;
  text: string;
  children: XmlNode[];
}

/** An entry with its group, its expiry time, and whether KeePassXC's search includes it */
type CollectedEntry = RawEntry & { group: string; expiryTime: string; searchable: boolean };

/** The characters of the named XML entities */
const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'" };

/** The seconds between 0001-01-01, from which KDBX 4 counts its times, and 1970-01-01 */
const KDBX4_EPOCH_OFFSET = 62135596800;

/** The child elements of a node with the given name */
const children = (node: XmlNode | undefined, name: string): XmlNode[] =>
  node?.children.filter((child) => child.name === name) ?? [];

/** The text of the first child element of a node with the given name, empty if there is none */
const childText = (node: XmlNode | undefined, name: string): string => children(node, name)[0]?.text ?? "";

/**
 * Collects the entries of a group and its subgroups, in the order KeePassXC
 * searches references (the entries of a group before its subgroups)
 *
 * Every entry is collected, as hidden ones can still be referenced, and marked
 * as searchable or not as KeePassXC's search does. The recycle bin isn't
 * searchable. A group whose search is disabled (`EnableSearching` set to
 * `false`) isn't either, nor its subgroups, unless a subgroup enables it again.
 * `null` inherits the setting of the parent group
 *
 * @param group - The group to collect the entries from
 * @param path - The path of the group (empty for the root group)
 * @param searchable - Whether the parent group is searchable
 * @param recycleBinUuid - The UUID of the recycle bin group
 * @param entries - The array the entries are added to
 */
const collectEntries = (
  group: XmlNode,
  path: string,
  searchable: boolean,
  recycleBinUuid: string,
  entries: CollectedEntry[],
): void => {
  const enableSearching = childText(group, "EnableSearching").toLowerCase();
  if (childText(group, "UUID") === recycleBinUuid) searchable = false;
  else if (enableSearching === "true" || enableSearching === "false") searchable = enableSearching === "true";
  // only the direct entries, as the previous versions of an entry are nested in its `History`
  for (const entry of children(group, "Entry")) {
    const times = children(entry, "Times")[0];
    entries.push({
      group: path,
      // KeePassXC writes an `ExpiryTime` on every entry, only used when `Expires` is set
      expiryTime: childText(times, "Expires").toLowerCase() === "true" ? parseTime(childText(times, "ExpiryTime")) : "",
      searchable,
      // KeePassXC writes the UUID in base64, but references use its hex form
      uuid: Buffer.from(childText(entry, "UUID"), "base64").toString("hex"),
      fields: new Map(children(entry, "String").map((field) => [childText(field, "Key"), childText(field, "Value")])),
    });
  }
  for (const subgroup of children(group, "Group")) {
    const name = childText(subgroup, "Name");
    collectEntries(subgroup, path ? `${path}/${name}` : name, searchable, recycleBinUuid, entries);
  }
};

/**
 * Compares two entries, first by their title and then by their username
 * (entries without username last)
 *
 * @param a - The first entry
 * @param b - The second entry
 * @returns Negative if `a` comes first, positive if `b` does, 0 otherwise
 */
const compareEntries = (a: Entry, b: Entry): number => {
  const titleComparison = a.title.localeCompare(b.title);
  if (titleComparison !== 0) return titleComparison;
  return a.username ? (b.username ? a.username.localeCompare(b.username) : -1) : 1;
};

/**
 * Decodes the XML entities of a text (`&amp;`, `&#65;`, `&#x41;`, ...)
 *
 * @param text - The text to decode
 * @returns The decoded text
 */
const decode = (text: string): string =>
  text.replace(/&(#x[0-9a-f]+|#\d+|\w+);/gi, (match, code: string) =>
    // "#x41" becomes "0x41" and "#65" becomes "065", which `Number` both reads
    code.startsWith("#") ? String.fromCodePoint(Number(`0${code.slice(1)}`)) : (ENTITIES[code] ?? match),
  );

/**
 * Gets the TOTP URL of an entry
 *
 * KeePassXC stores it in the `otp` field. Entries made with KeePassXC < 2.6
 * store the seed in `TOTP Seed`, and the period and digits in `TOTP Settings`
 * (e.g. `30;6`), from which the URL is built
 *
 * @param fields - The fields of the entry
 * @returns The TOTP URL, or an empty string if there is none
 */
const getTotpUrl = (fields: Map<string, string>): string => {
  const seed = fields.get("TOTP Seed");
  if (fields.has("otp") || !seed) return fields.get("otp") ?? "";
  const [period, digits] = (fields.get("TOTP Settings") ?? "").split(";");
  // the label is required by the URL format but not used to generate a code
  return `otpauth://totp/KeePassXC?secret=${encodeURIComponent(seed)}&period=${period || 30}&digits=${digits || 6}`;
};

/**
 * Converts a time of the XML export into an ISO date
 *
 * KDBX 3.1 databases write ISO dates, KDBX 4 ones the base64 of the seconds
 * since 0001-01-01 (a little-endian int64)
 *
 * @param time - The time, as written in the XML
 * @returns The ISO date
 */
const parseTime = (time: string): string =>
  /^\d{4}-/.test(time)
    ? time
    : new Date((Number(Buffer.from(time, "base64").readBigInt64LE()) - KDBX4_EPOCH_OFFSET) * 1000).toISOString();

/**
 * Parses the XML written by KeePassXC into a tree of nodes
 *
 * KeePassXC writes plain elements, attributes, text and entities only (no CDATA
 * nor comments), so a single regex is enough. Attributes are ignored as they
 * aren't needed. The XML declaration and the indentation end up in the text of
 * non-leaf nodes, which is never read
 *
 * @param xml - The XML to parse
 * @returns A node without name holding the document element
 */
const parseXml = (xml: string): XmlNode => {
  const document: XmlNode = { name: "", text: "", children: [] };
  const stack = [document];
  for (const [, closing, name, selfClosing, text] of xml.matchAll(/<(\/?)([\w:.-]+)[^>]*?(\/?)>|([^<]+)/g)) {
    const parent = stack[stack.length - 1];
    if (text !== undefined) {
      parent.text += decode(text);
    } else if (closing) {
      stack.pop();
    } else {
      const node: XmlNode = { name, text: "", children: [] };
      parent.children.push(node);
      if (!selfClosing) stack.push(node);
    }
  }
  return document;
};

/**
 * Converts the XML export of the KeePassXC CLI into a sorted array of entries
 *
 * Entries that KeePassXC's search excludes are left out. The array is sorted
 * first by the title, and then by the username
 *
 * @param xml - The XML returned from the KeePassXC CLI
 * @returns The sorted entries
 */
const parseXmlEntries = (xml: string): Entry[] => {
  const keePassFile = children(parseXml(xml), "KeePassFile")[0];
  const recycleBinUuid = childText(children(keePassFile, "Meta")[0], "RecycleBinUUID");
  const allEntries: CollectedEntry[] = [];
  for (const rootGroup of children(children(keePassFile, "Root")[0], "Group")) {
    collectEntries(rootGroup, "", true, recycleBinUuid, allEntries);
  }
  const entries = allEntries
    .filter((entry) => entry.searchable)
    .map((entry) => {
      const resolve = (key: string) => resolvePlaceholders(entry.fields.get(key) ?? "", entry, allEntries);
      return {
        uuid: entry.uuid,
        group: entry.group,
        title: resolve("Title"),
        username: resolve("UserName"),
        password: resolve("Password"),
        url: resolve("URL"),
        notes: resolve("Notes"),
        totpUrl: getTotpUrl(entry.fields),
        expiryTime: entry.expiryTime,
      };
    });
  return entries.sort(compareEntries);
};

/**
 * Collects a group and its subgroups, leaving out the recycle bin
 *
 * @param group - The group to collect
 * @param path - The path of the group (empty for the root group)
 * @param recycleBinUuid - The UUID of the recycle bin group
 * @param groups - The array the groups are added to
 */
const collectGroups = (group: XmlNode, path: string, recycleBinUuid: string, groups: Group[]): void => {
  if (childText(group, "UUID") === recycleBinUuid) return;
  const titles = children(group, "Entry").map((entry) =>
    childText(
      children(entry, "String").find((field) => childText(field, "Key") === "Title"),
      "Value",
    ),
  );
  groups.push({ path, titles });
  for (const subgroup of children(group, "Group")) {
    const name = childText(subgroup, "Name");
    collectGroups(subgroup, path ? `${path}/${name}` : name, recycleBinUuid, groups);
  }
};

/**
 * Converts the XML export of the KeePassXC CLI into its groups, as entries can be
 * saved in any of them: those whose search is disabled and the empty ones are
 * included, the recycle bin isn't
 *
 * @param xml - The XML returned from the KeePassXC CLI
 * @returns The groups, the root group first
 */
const parseXmlGroups = (xml: string): Group[] => {
  const keePassFile = children(parseXml(xml), "KeePassFile")[0];
  const recycleBinUuid = childText(children(keePassFile, "Meta")[0], "RecycleBinUUID");
  const groups: Group[] = [];
  for (const rootGroup of children(children(keePassFile, "Root")[0], "Group")) {
    collectGroups(rootGroup, "", recycleBinUuid, groups);
  }
  return groups;
};

export type { Entry, Group };
export { compareEntries, parseXmlEntries, parseXmlGroups };
