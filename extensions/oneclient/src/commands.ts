import { stat } from "node:fs/promises";
import { cliPath, runCli } from "./cli";
import { mapSome, remember } from "./downloads";

export interface Field {
  flag?: string;
  name: string;
  type: "checkbox" | "text" | "file" | "choice";
  required: boolean;
  multiple: boolean;
  help: string;
  choices: { value: string; title: string }[];
  initial?: string;
}

export interface Command {
  path: string[];
  about: string;
  fields: Field[];
  asks: boolean;
}

export const friendly = (text: string) =>
  text
    .replace(/`[^`]*`|\bcluster(?!s?-)/gi, (m) => (m[0] === "`" ? m : m[0] === "C" ? "Instance" : "instance"))
    .replace(/\ba instance/g, "an instance")
    .replace(/\bA instance/g, "An instance");

const HIDDEN = [
  /^(setup|ps|help)$/,
  /^clusters? (launch|stop|bisect)$/,
  /^cluster log (show|follow|upload)$/,
  /^cluster (package|world|world datapack) rm$/,
];
const RISKY =
  /^(rm|remove|reset|clean|restore|discard-old|stop|unlink|unset|quit|disable|decline|publish|accept|dedicated|shared)$/;

const OVERWRITES =
  /^cluster (sync|modpack (add|update)|world datapack add|share (pull|cloud (sync|resolve)))$|^cloud sync$/;

export const overwrites = ({ path }: Pick<Command, "path">) => OVERWRITES.test(path.join(" "));
export const isRisky = (command: Command) =>
  command.asks || overwrites(command) || RISKY.test(command.path[command.path.length - 1]);

function section(help: string, heading: string) {
  const lines = help.split("\n");
  const start = lines.indexOf(`${heading}:`);
  if (start < 0) return [];
  const end = lines.findIndex((line, i) => i > start && /^\S/.test(line));
  return lines.slice(start + 1, end < 0 ? undefined : end);
}

function entries(lines: string[]) {
  const found: string[][] = [];
  for (const line of lines) {
    if (/^ {2,6}\S/.test(line)) found.push([line.trim()]);
    else if (line.trim()) found[found.length - 1]?.push(line.trim());
  }
  return found;
}

function readField([head, ...rest]: string[], usage: string): Field | undefined {
  const [names, ...inline] = head.split(/\s{2,}/);
  const flag = names.match(/--[\w-]+/)?.[0];
  const value = names.match(/[<[]([A-Z_]+)[>\]](\.\.\.)?/);
  if (!flag && !value) return undefined;
  if (["--help", "--verbose", "--yes", "--json"].includes(flag ?? "")) return undefined;

  const listed = rest.filter((line) => line.startsWith("- "));
  const text = [...inline, ...rest.filter((l) => !listed.includes(l) && l !== "Possible values:")].join(" ");
  const inBrackets = text.match(/\[possible values: ([^\]]+)\]/)?.[1].split(/,\s*/) ?? [];
  const choices = listed.length
    ? listed.map((l) => {
        const [, name, about] = l.match(/^- ([^\s:]+):?\s*(.*)$/)!;
        return { value: name, title: about ? `${name} (${friendly(about)})` : name };
      })
    : inBrackets.map((name) => ({ value: name, title: name }));
  const name = value?.[1] ?? "";
  const help = friendly(text.replace(/\[(possible values|default|alias|aliases): [^\]]*\]/g, "").trim());
  const isFile = /^(FILES|COVER|SCAN|DIR)$/.test(name) || (!flag && name === "PATH") || /launcher folder/i.test(help);
  return {
    flag,
    name: flag?.slice(2) ?? name.toLowerCase(),
    type: !value ? "checkbox" : choices.length ? "choice" : isFile ? "file" : "text",
    required: flag ? new RegExp(`${flag} <`).test(usage) : names.startsWith("<"),
    multiple:
      !!value && name !== "QUERY" && (!!value[2] || /repeat for several/.test(text) || (!!flag && /S$/.test(name))),
    help,
    choices,
    initial: text.match(/\[default: ([^\]]+)\]/)?.[1],
  };
}

export function parseHelp(path: string[], help: string): { command: Command } | { children: string[] } {
  const under = entries(section(help, "Commands")).map(([head]) => head.split(/\s+/)[0]);
  if (under.length) return { children: under.filter((name) => name !== "help") };
  const usage = help.split("\n").find((line) => line.startsWith("Usage:")) ?? "";
  const all = [...entries(section(help, "Arguments")), ...entries(section(help, "Options"))];
  const about = friendly(
    help
      .split(/\n\s*\n/)[0]
      .replace(/\s*\n\s*/g, " ")
      .trim(),
  );
  return {
    command: {
      path,
      about,
      fields: all.map((entry) => readField(entry, usage)).filter((f) => !!f),
      asks: /--yes\b/.test(help),
    },
  };
}

const withInstance = ([first, ...rest]: string[], id: number | string) =>
  first === "cluster" && rest.length ? [first, String(id), ...rest] : [first, ...rest].filter(Boolean);

async function read(path: string[]): Promise<Command[]> {
  if (HIDDEN.some((pattern) => pattern.test(path.join(" ")))) return [];
  const args = path[0] === "cluster" ? ["cluster", "0", ...path.slice(1)] : path;
  const parsed = parseHelp(path, await runCli([...args, "--help"], 30_000));
  if ("command" in parsed) return [parsed.command];
  return (await mapSome(parsed.children, (name) => read([...path, name]))).flat();
}

export async function getCommands() {
  const path = cliPath();
  const { mtimeMs, size } = await stat(path);
  return remember(`all commands ${path} ${mtimeMs} ${size}`, () => read([]));
}

export function buildArgs(command: Command, id: number | undefined, values: Record<string, unknown>) {
  const flags: string[] = [];
  const rest: string[] = [];
  for (const [i, field] of command.fields.entries()) {
    const value = values[`field-${i}`];
    if (field.type === "checkbox") {
      if (value) flags.push(field.flag!);
      continue;
    }
    const lines = Array.isArray(value)
      ? value
      : field.multiple
        ? String(value ?? "").split("\n")
        : [String(value ?? "")];
    const filled = lines.map((line) => line.trim()).filter(Boolean);
    if (field.required && !filled.length) throw new Error(`Fill in ${field.name.replace(/[-_]/g, " ")}`);
    if (field.flag) flags.push(...filled.map((v) => `${field.flag}=${v}`));
    else rest.push(...filled);
  }
  if (command.asks) flags.push("--yes");
  return [...withInstance(command.path, id ?? 0), ...flags, ...(rest.length ? ["--", ...rest] : [])];
}
