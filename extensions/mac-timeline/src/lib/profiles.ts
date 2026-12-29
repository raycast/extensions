import type { ProfileScope } from "./events";

export interface Payload {
  identifier?: string;
  type: string;
  /** The settings in the old property list text format. Never shown or stored as it is. */
  data?: string;
  otherInfo?: unknown;
}

export interface InstalledProfile {
  scope: ProfileScope;
  identifier: string;
  uuid: string;
  name: string;
  organization?: string;
  installSource?: string;
  installDate: Date;
  payloads: Payload[];
}

export interface Inventory {
  profiles: InstalledProfile[];
  /** Profiles without ID or installation date, and the scopes they are missing from. */
  skipped: number;
  incomplete: ProfileScope[];
}

export type Value = string | Value[] | { [key: string]: Value };

type Node = Record<string, unknown>;

const PREFIX = "spconfigprofile_";
const INSTALL_DATE = /\((\d{4}-\d\d-\d\d) (\d\d:\d\d:\d\d) ([+-]\d\d)(\d\d)\)/;

const text = (value: unknown): string | undefined => (typeof value === "string" && value ? value : undefined);
const children = (node: unknown): Node[] => {
  const items = (node as Node)?._items;
  return Array.isArray(items) ? items.filter((item): item is Node => typeof item === "object" && item !== null) : [];
};

function installDate(value: unknown): Date | undefined {
  const match = INSTALL_DATE.exec(text(value) ?? "");
  const date = match && new Date(`${match[1]}T${match[2]}${match[3]}:${match[4]}`);
  return date && !Number.isNaN(date.getTime()) ? date : undefined;
}

function payload(node: Node): Payload {
  return {
    identifier: text(node[`${PREFIX}payload_identifier`]),
    type: text(node._name) ?? "payload",
    data: text(node[`${PREFIX}payload_data`]),
    otherInfo: node[`${PREFIX}other_info`],
  };
}

/** Reads `system_profiler -json SPConfigurationProfileDataType`. Throws without quoting the input. */
export function parseInventory(json: string): Inventory {
  let sections: unknown;
  try {
    sections = (JSON.parse(json) as Node).SPConfigurationProfileDataType;
  } catch {
    // The parser's own message would quote profile contents.
    sections = undefined;
  }
  if (!Array.isArray(sections)) throw new Error("The profile report is not valid");

  const inventory: Inventory = { profiles: [], skipped: 0, incomplete: [] };
  const walk = (node: Node, scope: ProfileScope) => {
    const name = text(node._name) ?? "";
    if (name.startsWith(`${PREFIX}section_`)) scope = name.includes("user") ? "User" : "Device";
    else if (Object.keys(node).some((key) => key.startsWith(`${PREFIX}profile_`))) {
      const identifier = text(node[`${PREFIX}profile_identifier`]);
      const date = installDate(node[`${PREFIX}install_date`]);
      if (!identifier || !date) {
        inventory.skipped++;
        inventory.incomplete.push(scope);
        return;
      }
      inventory.profiles.push({
        scope,
        identifier,
        uuid: text(node[`${PREFIX}profile_uuid`]) ?? "",
        name: name || identifier,
        organization: text(node[`${PREFIX}organization`]),
        installSource: text(node[`${PREFIX}install_source`]),
        installDate: date,
        payloads: children(node).map(payload),
      });
      return;
    }
    children(node).forEach((child) => walk(child, scope));
  };
  sections.forEach((section) => walk(section as Node, "Device"));
  return inventory;
}

/** Dictionaries, lists, strings and data in the old property list format. Undefined if it does not parse. */
export function parsePropertyList(source: string): Value | undefined {
  let position = 0;
  const fail = () => {
    throw new Error("Not a property list");
  };
  const match = (pattern: RegExp) => {
    pattern.lastIndex = position;
    const found = pattern.exec(source);
    if (found) position = pattern.lastIndex;
    return found?.[0];
  };
  const skipSpace = () => match(/\s*/y);
  const take = (character: string) => {
    skipSpace();
    if (source[position] !== character) return false;
    position++;
    return true;
  };

  const value = (): Value => {
    skipSpace();
    const data = match(/\{length = \d+, (?:bytes|capacity) = [^}]*\}|<[0-9a-fA-F\s.]*>/y);
    if (data) return data;
    if (take("{")) {
      // Without a prototype, a key such as "__proto__" is a key like any other.
      const dictionary = Object.create(null) as Record<string, Value>;
      while (!take("}")) {
        const key = atom();
        if (!take("=")) fail();
        dictionary[key] = value();
        if (!take(";")) fail();
      }
      return dictionary;
    }
    if (take("(")) {
      const list: Value[] = [];
      while (!take(")")) {
        list.push(value());
        if (!take(",") && source[position] !== ")") fail();
      }
      return list;
    }
    return atom();
  };

  const atom = (): string => {
    skipSpace();
    const quoted = match(/"(?:[^"\\]|\\[\s\S])*"/y);
    if (quoted !== undefined) return quoted.slice(1, -1).replace(/\\([\s\S])/g, "$1");
    return match(/[^\s;,=(){}<>"]+/y) ?? fail();
  };

  try {
    const result = value();
    skipSpace();
    return position === source.length ? result : undefined;
  } catch {
    return undefined;
  }
}
