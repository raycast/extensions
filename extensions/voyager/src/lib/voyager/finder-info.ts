import { spawn } from "node:child_process";
import { constants } from "node:fs";
import { open } from "node:fs/promises";
import type { FileSelection } from "./operations.ts";

export type FinderInfo = { tags: string[]; comment: string };

export function tagName(value: string) {
  return value.replace(/\n[0-7]$/, "");
}

export function tagColorCode(value: string) {
  return Number(/\n([0-7])$/.exec(value)?.[1] ?? 0);
}

// Finder's built-in tags carry these color codes when added from the sidebar.
const BUILT_IN_TAG_COLORS: Record<string, number> = {
  Gray: 1,
  Green: 2,
  Purple: 3,
  Blue: 4,
  Yellow: 5,
  Red: 6,
  Orange: 7,
};

/** The tags the editor offers: the item's own tags, then Finder's sidebar tags. */
export function tagChoices(current: string[], sidebar: string[]) {
  const choices = new Map(current.map((tag) => [tagName(tag), tag]));
  for (const name of sidebar) {
    if (name.trim() && !choices.has(name)) choices.set(name, `${name}\n${BUILT_IN_TAG_COLORS[name] ?? 0}`);
  }
  return [...choices.values()];
}

export function editedTags(names: string[], choices: string[]) {
  const byName = new Map(choices.map((tag) => [tagName(tag), tag]));
  return Array.from(new Set(names), (name) => byName.get(name) ?? `${name}\n0`);
}

const editContextScript = `
  function run(argv) {
    const sidebar = ObjC.deepUnwrap($.NSUserDefaults.alloc.initWithSuiteName("com.apple.finder").arrayForKey("FavoriteTagNames"));
    const kind = Ref();
    $.NSURL.fileURLWithPath(argv[0]).getResourceValueForKeyError(kind, $.NSURLLocalizedTypeDescriptionKey, null);
    return JSON.stringify({ kind: ObjC.unwrap(kind[0]), sidebarTags: sidebar });
  }
`;

/** Finder's kind for the item and its sidebar tags. Display only, so a failed read leaves them empty. */
export async function editContext(path: string): Promise<{ kind: string; sidebarTags: string[] }> {
  try {
    // Only the display lookup needs the Raycast runtime, not file operations in Node.
    const { runAppleScript } = await import("@raycast/utils");
    const output = await runAppleScript(editContextScript, [path], { language: "JavaScript" });
    const { kind, sidebarTags } = JSON.parse(output);
    return {
      kind: typeof kind === "string" ? kind : "",
      sidebarTags: Array.isArray(sidebarTags)
        ? sidebarTags.filter((tag) => typeof tag === "string" && !/[\r\n]/.test(tag))
        : [],
    };
  } catch {
    return { kind: "", sidebarTags: [] };
  }
}

// Pass the verified item as fd 3, not a path that could be replaced during the edit.
const finderAttributes = `
  ObjC.import("Foundation");
  ObjC.bindFunction("fgetxattr", ["long", ["int", "char *", "void *", "unsigned long", "unsigned int", "int"]]);
  ObjC.bindFunction("fsetxattr", ["int", ["int", "char *", "void *", "unsigned long", "unsigned int", "int"]]);
  ObjC.bindFunction("fremovexattr", ["int", ["int", "char *", "int"]]);
  ObjC.bindFunction("__error", ["int *", []]);
  const plist = $.NSPropertyListSerialization;
  const keys = { tags: "com.apple.metadata:_kMDItemUserTags", comment: "com.apple.metadata:kMDItemFinderComment" };
  function read(key, empty) {
    const length = $.fgetxattr(3, key, null, 0, 0, 0);
    if (length < 0 && $.__error()[0] === 93) return empty; // ENOATTR
    if (length <= 0) throw Error();
    const buffer = $.NSMutableData.dataWithLength(length);
    if ($.fgetxattr(3, key, buffer.mutableBytes, length, 0, 0) !== length) throw Error();
    return ObjC.deepUnwrap(plist.propertyListWithDataOptionsFormatError(buffer, 0, null, null));
  }
  function write(key, value) {
    if (!value.length) {
      if ($.fremovexattr(3, key, 0) !== 0) throw Error();
      return;
    }
    const data = plist.dataWithPropertyListFormatOptionsError($(value), 200, 0, null);
    if (data.isNil() || $.fsetxattr(3, key, data.bytes, data.length, 0, 0) !== 0) throw Error();
  }
  function snapshot() {
    return { tags: read(keys.tags, []), comment: read(keys.comment, "") };
  }
  function run() {
    const input = $.NSFileHandle.fileHandleWithStandardInput.readDataToEndOfFile;
    const { before, after } = JSON.parse(ObjC.unwrap($.NSString.alloc.initWithDataEncoding(input, 4)));
    const current = snapshot();
    if (!after) return JSON.stringify(current);
    for (const field of Object.keys(keys)) {
      if (JSON.stringify(current[field]) !== JSON.stringify(before[field])) throw Error();
    }
    for (const field of Object.keys(keys)) {
      if (JSON.stringify(current[field]) !== JSON.stringify(after[field])) write(keys[field], after[field]);
    }
    return JSON.stringify(snapshot());
  }
`;

export async function finderInfo(
  selection: FileSelection,
  edit?: { before: FinderInfo; after: FinderInfo },
): Promise<FinderInfo> {
  const file = await open(selection.path, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
  try {
    const stat = await file.stat({ bigint: true });
    const expected = selection.stat;
    if (
      (!stat.isFile() && !stat.isDirectory()) ||
      stat.dev !== expected.dev ||
      stat.ino !== expected.ino ||
      stat.birthtimeNs !== expected.birthtimeNs ||
      stat.size !== expected.size ||
      stat.ctimeNs !== expected.ctimeNs ||
      stat.mtimeNs !== expected.mtimeNs
    )
      throw new Error();
    const child = spawn("/usr/bin/osascript", ["-l", "JavaScript", "-e", finderAttributes], {
      stdio: ["pipe", "pipe", "ignore", file.fd],
    });
    const output = await new Promise<string>((resolve, reject) => {
      let result = "";
      child.on("error", reject);
      if (!child.stdout || !child.stdin) return reject(new Error());
      child.stdout.setEncoding("utf8").on("data", (chunk) => (result += chunk));
      child.on("close", (code) => (code === 0 ? resolve(result) : reject(new Error())));
      child.stdin.on("error", reject);
      child.stdin.end(JSON.stringify(edit ?? {}));
    });
    const { tags, comment } = JSON.parse(output);
    if (
      !Array.isArray(tags) ||
      !tags.every((tag) => typeof tag === "string" && !/[\r\n]/.test(tagName(tag))) ||
      typeof comment !== "string"
    )
      throw new Error();
    return { tags, comment };
  } finally {
    await file.close();
  }
}
