import {
  readFile,
  realpath,
  stat,
  open,
  copyFile,
  access,
} from "node:fs/promises";
import { constants } from "node:fs";
import { homedir } from "node:os";
import { join, isAbsolute } from "node:path";
import { parseForESLint, AST } from "toml-eslint-parser";
import { parse } from "smol-toml";

export interface Snapshot {
  path: string;
  text: string;
}
const expand = (p: string, home: string) =>
  p.startsWith("~/") ? join(home, p.slice(2)) : p;
async function exists(p: string) {
  try {
    await access(p);
    return true;
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code === "ENOENT") return false;
    throw e;
  }
}
export async function discoverConfig(
  custom?: string,
  env = process.env,
  home = homedir(),
): Promise<string> {
  const configHome = env.XDG_CONFIG_HOME || join(home, ".config");
  for (const lua of [
    env.PANERU_LUA,
    join(home, ".paneru.lua"),
    join(configHome, "paneru/init.lua"),
  ].filter((x): x is string => !!x)) {
    if (await exists(lua))
      throw new Error(
        `Lua configuration detected at ${lua}. Paneru ignores TOML while Lua is active. Edit that script instead.`,
      );
  }
  const candidates = custom?.trim()
    ? [expand(custom.trim(), home)]
    : [
        env.PANERU_CONFIG,
        join(home, ".paneru"),
        join(home, ".paneru.toml"),
        join(configHome, "paneru/paneru.toml"),
      ].filter((x): x is string => !!x);
  for (const p of candidates) {
    if (!isAbsolute(p)) throw new Error("Configuration path must be absolute.");
    if (await exists(p)) return realpath(p);
  }
  throw new Error(
    "No existing TOML configuration found. Set the active file in extension preferences. No file was created.",
  );
}
export async function loadConfig(path: string): Promise<Snapshot> {
  const resolved = await realpath(path);
  if (!(await stat(resolved)).isFile())
    throw new Error("Configuration must be a regular file.");
  const text = await readFile(resolved, "utf8");
  parse(text);
  return { path: resolved, text };
}
const parts = (key: AST.TOMLKey) =>
  key.keys.map((k) => (k.type === "TOMLBare" ? k.name : k.value));
export interface Entry {
  path: string[];
  node: AST.TOMLKeyValue;
}
export function entries(text: string): Entry[] {
  const result: Entry[] = [];
  function visit(nodes: AST.TOMLKeyValue[], prefix: string[]) {
    for (const node of nodes) {
      const path = [...prefix, ...parts(node.key)];
      result.push({ path, node });
      if (node.value.type === "TOMLInlineTable") visit(node.value.body, path);
    }
  }
  for (const node of parseForESLint(text).ast.body[0].body) {
    if (node.type === "TOMLTable") {
      if (node.kind === "standard")
        visit(node.body, node.resolvedKey.map(String));
    } else visit([node], []);
  }
  return result;
}
const same = (a: string[], b: string[]) =>
  JSON.stringify(a) === JSON.stringify(b);
export function rawValue(text: string, path: string[]): string | undefined {
  const entry = entries(text).find((e) => same(e.path, path));
  return entry ? text.slice(...entry.node.value.range) : undefined;
}
export function patchValue(text: string, path: string[], raw?: string): string {
  if (raw !== undefined) parse(`value = ${raw}`);
  const all = entries(text);
  const entry = all.find((e) => same(e.path, path));
  let result: string;
  if (entry) {
    const node = entry.node;
    if (raw !== undefined)
      result =
        text.slice(0, node.value.range[0]) +
        raw +
        text.slice(node.value.range[1]);
    else {
      let [start, end] = node.range;
      if (node.parent.type === "TOMLInlineTable") {
        const siblings = node.parent.body;
        const i = siblings.indexOf(node);
        if (siblings[i + 1]) end = siblings[i + 1].range[0];
        else if (i > 0) start = siblings[i - 1].range[1];
      }
      result = text.slice(0, start) + text.slice(end);
    }
  } else {
    if (raw === undefined) return text;
    const inline = all
      .filter(
        (e) =>
          e.node.value.type === "TOMLInlineTable" &&
          e.path.length < path.length &&
          same(e.path, path.slice(0, e.path.length)),
      )
      .sort((a, b) => b.path.length - a.path.length)[0];
    const key = (p: string[]) => p.map((k) => JSON.stringify(k)).join(".");
    if (inline && inline.node.value.type === "TOMLInlineTable") {
      const node = inline.node.value;
      const at = node.range[1] - 1;
      result =
        text.slice(0, at) +
        (node.body.length ? ", " : "") +
        key(path.slice(inline.path.length)) +
        " = " +
        raw +
        text.slice(at);
    } else {
      const tables = parseForESLint(text).ast.body[0].body.filter(
        (n): n is AST.TOMLTable =>
          n.type === "TOMLTable" && n.kind === "standard",
      );
      const table = tables
        .filter(
          (t) =>
            t.resolvedKey.length < path.length &&
            same(
              t.resolvedKey.map(String),
              path.slice(0, t.resolvedKey.length),
            ),
        )
        .sort((a, b) => b.resolvedKey.length - a.resolvedKey.length)[0];
      const at = table ? text.indexOf("\n", table.key.range[1]) + 1 : 0;
      const nl = text.includes("\r\n") ? "\r\n" : "\n";
      if (table && !at)
        result =
          text +
          nl +
          key(path.slice(table.resolvedKey.length)) +
          " = " +
          raw +
          nl;
      else
        result =
          text.slice(0, at) +
          key(path.slice(table?.resolvedKey.length ?? 0)) +
          " = " +
          raw +
          nl +
          text.slice(at);
    }
  }
  parse(result);
  return result;
}
export async function saveConfig(
  snapshot: Snapshot,
  text: string,
): Promise<Snapshot> {
  parse(text);
  if (text === snapshot.text) return snapshot;
  await access(snapshot.path, constants.W_OK);
  const file = await open(snapshot.path, "r+");
  try {
    if ((await file.readFile("utf8")) !== snapshot.text)
      throw new Error(
        "Configuration changed externally. Reload before saving.",
      );
    const backup = `${snapshot.path}.raycast-backup-${Date.now()}`;
    await copyFile(snapshot.path, backup, constants.COPYFILE_EXCL);
    // Preserve the watched inode and symlink target. Paneru reloads this file on save.
    const data = Buffer.from(text);
    let offset = 0;
    while (offset < data.length) {
      const result = await file.write(
        data,
        offset,
        data.length - offset,
        offset,
      );
      offset += result.bytesWritten;
    }
    await file.truncate(data.length);
    await file.sync();
  } finally {
    await file.close();
  }
  return { path: snapshot.path, text };
}

export function removeRule(text: string, name: string): string {
  const inline = entries(text).find((e) => same(e.path, ["windows", name]));
  if (inline) return patchValue(text, ["windows", name]);
  const nodes = parseForESLint(text).ast.body[0].body;
  const ranges: [number, number][] = [];
  for (const node of nodes) {
    if (
      node.type === "TOMLTable" &&
      node.resolvedKey[0] === "windows" &&
      node.resolvedKey[1] === name
    )
      ranges.push(node.range);
    if (
      node.type === "TOMLKeyValue" &&
      same(parts(node.key).slice(0, 2), ["windows", name])
    )
      ranges.push(node.range);
    if (
      node.type === "TOMLTable" &&
      same(node.resolvedKey.map(String), ["windows"])
    ) {
      for (const child of node.body)
        if (parts(child.key)[0] === name) ranges.push(child.range);
    }
  }
  for (const [start, end] of ranges.sort((a, b) => b[0] - a[0]))
    text = text.slice(0, start) + text.slice(end);
  parse(text);
  return text;
}
