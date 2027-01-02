import { XMLParser } from "fast-xml-parser";
import { join } from "node:path";
import { run } from "./system";

type XmlNode = { [tag: string]: XmlNode[] | string | undefined };

const parser = new XMLParser({ preserveOrder: true, parseTagValue: false, ignoreDeclaration: true });

function children(nodes: XmlNode[], tag: string): XmlNode[] {
  const found = nodes.find((node) => tag in node)?.[tag];
  return Array.isArray(found) ? found : [];
}

function text(node: XmlNode | undefined, tag: string): string | undefined {
  const value = node && children([node], tag)[0]?.["#text"];
  return typeof value === "string" && value !== "" ? value : undefined;
}

export async function readInfoPlist(appPath: string): Promise<ReadonlyMap<string, string>> {
  const path = join(appPath, "Contents", "Info.plist");
  const xml = await run("/usr/bin/plutil", ["-convert", "xml1", "-o", "-", path]);
  const entries = children(children(parser.parse(xml) as XmlNode[], "plist"), "dict");
  const strings = new Map<string, string>();
  entries.forEach((entry, index) => {
    const key = text(entry, "key");
    const value = text(entries[index + 1], "string");
    if (key && value) strings.set(key, value);
  });
  return strings;
}
