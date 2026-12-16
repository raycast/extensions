import { readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import type { ConfigFile } from "./config";
import { runMise } from "./exec";
import type { MiseLocation } from "./locate";
import type { MiseOperation } from "./operations";
import { atLeast } from "./version";

// mise 2026.11.15 (jdx/mise#16167) removed the ubi backend. A ubi: tool left in a config drops out of
// `mise ls` with only a warning, and `use` and `upgrade` fail on it. The github: backend takes over.
export const UBI_REMOVED_IN = "2026.11.15";
export const UBI_GUIDE = "https://mise.jdx.dev/dev-tools/backends/ubi.html";

export function ubiRemoved(location: MiseLocation): boolean {
  return atLeast(location.version, UBI_REMOVED_IN);
}

export type RemovedBackendTool = { name: string; configFile: string; replacement: string };

export function removedBackendTools(files: ConfigFile[]): RemovedBackendTool[] {
  return files.flatMap(({ path, tools }) =>
    tools
      .filter((name) => name.startsWith("ubi:"))
      .map((name) => ({ name, configFile: path, replacement: `github:${name.slice("ubi:".length)}` })),
  );
}

// The entry as the config file writes it. `mise config get` prints a plain version bare (14, latest)
// and a table with options as TOML lines (version = "14" / exe = "rg"). ubi's options don't map
// one to one onto github's, so only a bare version is switched for the user.
export type ToolRequest = { version: string } | { options: string };

export async function readToolRequest(location: MiseLocation, tool: RemovedBackendTool): Promise<ToolRequest> {
  const key = `tools.${JSON.stringify(tool.name)}`;
  const result = await runMise(location, ["config", "get", "--file", tool.configFile, key]);
  if (result.code !== 0) throw new Error(result.stderr.trim() || `mise config get exited with ${result.code}`);
  return parseToolRequest(result.stdout);
}

export function parseToolRequest(stdout: string): ToolRequest {
  const value = stdout.trim();
  return /^[^\s="'[{]+$/.test(value) ? { version: value } : { options: value };
}

// `use` comes first so a failed install leaves the ubi: entry where it was.
export function switchToGithub(tool: RemovedBackendTool, version: string): MiseOperation {
  return {
    args: ["use", "--path", tool.configFile, `${tool.replacement}@${version}`],
    andThen: [["unuse", "--path", tool.configFile, tool.name]],
    title: `Switching ${tool.name} to ${tool.replacement}…`,
    successTitle: `${tool.name} switched to ${tool.replacement}`,
    failureTitle: `Switching ${tool.name} failed`,
  };
}

// mise 2026.12.0 (jdx/mise#16293) removed three config spellings that 2026.11 only warned about:
// env.mise.* (now env._.*), and `value` or `values` in a _.file, _.path or _.source table (now
// `path`), under env._ or vars._. A config that still uses one fails to parse, so every mise command
// the extension runs fails with the same miette report.
export const CONFIG_FORMS_REMOVED_IN = "2026.12.0";
export const CONFIG_FORMS_GUIDE = "https://mise.jdx.dev/environments/#deprecated-syntax";

export type RemovedConfigForm = { removed: string; replacement: string };
export type RemovedConfigError = { configFile: string; forms: RemovedConfigForm[] };

const PARSE_ERROR = "Invalid TOML in config file";
const REPORT_SOURCE = /╭─\[(.+):\d+:\d+\]/;
const ENV_MISE = "Environment variable 'mise' has no value";
const VARS_MISE = "`vars.mise` is not supported";
// mise reports this for any table a directive can't take, such as `_.file = { bogus = "a" }`, so the
// config itself has to show the removed key.
const DIRECTIVE_MISMATCH = "untagged enum MiseTomlEnvDirectiveValue";

// The report's excerpt shows the offending line under [env] but only the table header under [vars],
// so the config file is read when the excerpt doesn't show the key. `read` returns undefined when it can't.
export function parseRemovedConfigError(
  stderr: string,
  home: string,
  read: (path: string) => string | undefined,
): RemovedConfigError | undefined {
  const source = REPORT_SOURCE.exec(stderr)?.[1];
  if (!stderr.includes(PARSE_ERROR) || !source) return undefined;
  const configFile = source.startsWith("~/") ? join(home, source.slice(2)) : source;
  if (stderr.includes(ENV_MISE)) return { configFile, forms: [{ removed: "env.mise.*", replacement: "env._.*" }] };
  if (stderr.includes(VARS_MISE)) return { configFile, forms: [{ removed: "vars.mise.*", replacement: "vars._.*" }] };
  if (!stderr.includes(DIRECTIVE_MISMATCH)) return undefined;
  const excerpt = directiveForms(reportExcerpt(stderr));
  const forms = excerpt.length > 0 ? excerpt : directiveForms(read(configFile) ?? "");
  return forms.length > 0 ? { configFile, forms } : undefined;
}

export function removedConfigError(stderr: string): RemovedConfigError | undefined {
  return parseRemovedConfigError(stderr, homedir(), (path) => {
    try {
      return readFileSync(path, "utf8");
    } catch {
      return undefined;
    }
  });
}

// "~/.config/mise/config.toml: replace … with …"
export function removedConfigSummary({ configFile, forms }: RemovedConfigError, home = homedir()): string {
  const file = configFile.startsWith(home + "/") ? `~${configFile.slice(home.length)}` : configFile;
  return `${file}: ${forms.map((form) => `replace ${form.removed} with ${form.replacement}`).join("; ")}`;
}

const TABLE_HEADER = /^\s*\[\[?([^\]]*)\]\]?/;
const DIRECTIVE_HEADER = /(?:^|\.)_\.(file|path|source)$/;
const TABLE_KEY = /^\s*(values?)\s*=/;
const INLINE_DIRECTIVE = /\b_\.(file|path|source)\s*=.*?[{,]\s*(values?)\s*=/;

function directiveForms(text: string): RemovedConfigForm[] {
  const found = new Map<string, RemovedConfigForm>();
  let table = "";
  for (const line of text.split("\n")) {
    const header = TABLE_HEADER.exec(line);
    if (header) {
      table = header[1].replace(/\s/g, "");
      continue;
    }
    const directive = DIRECTIVE_HEADER.exec(table)?.[1];
    const key = directive ? TABLE_KEY.exec(line)?.[1] : undefined;
    const inline = INLINE_DIRECTIVE.exec(line);
    const match = directive && key ? [directive, key] : inline ? [inline[1], inline[2]] : undefined;
    if (!match) continue;
    const form = directiveForm(match[0], match[1]);
    found.set(form.removed, form);
  }
  return [...found.values()];
}

function directiveForm(directive: string, key: string): RemovedConfigForm {
  const value = key === "values" ? "[…]" : "…";
  return {
    removed: `_.${directive} = { ${key} = ${value} }`,
    replacement: `_.${directive} = { path = ${value} }`,
  };
}

// " 2 │ _.file = { value = "a.env" }" → "_.file = { value = "a.env" }"
function reportExcerpt(stderr: string): string {
  return stderr
    .split("\n")
    .flatMap((line) => /^\s*\d+ │ ?(.*)$/.exec(line)?.[1] ?? [])
    .join("\n");
}
