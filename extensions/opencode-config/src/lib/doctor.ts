import fs from "node:fs/promises";
import path from "node:path";
import type { ConfigDocument, JsonPath } from "./config-file";
import { checkEntity, EntityKind, listEntities } from "./entities";
import { groupForKey } from "./migrations";
import { contractHome } from "./paths";
import { findDeprecated, RootSchema } from "./schema";
import type { Scope } from "./scope";
import { findSecrets } from "./secrets";
import { validateConfig } from "./validate";

/** Health checks across config files, each with an optional automatic fix. */

export type Severity = "error" | "warning" | "info";

export type Fix =
  | { type: "migrate"; groups: string[] }
  | { type: "move-secret"; path: JsonPath }
  | { type: "add-schema" }
  | { type: "rename-dir"; from: string; to: string };

export interface Issue {
  id: string;
  severity: Severity;
  title: string;
  detail: string;
  scope: Scope;
  path?: JsonPath;
  fix?: Fix;
}

export const SEVERITY_ORDER: Severity[] = ["error", "warning", "info"];

export function diagnoseDocument(scope: Scope, doc: ConfigDocument, schema: RootSchema): Issue[] {
  if (!doc.exists) return [];
  const issues: Issue[] = [];
  const id = (suffix: string) => `${scope.id}|${suffix}`;
  const writable = !scope.readOnly;

  if (doc.errors.length > 0) {
    const first = doc.errors[0];
    issues.push({
      id: id("syntax"),
      severity: "error",
      title: "Syntax error",
      detail: `${first.message} at offset ${first.offset}${doc.errors.length > 1 ? ` (and ${doc.errors.length - 1} more)` : ""}. OpenCode can't read this file until it's fixed.`,
      scope,
    });
    return issues;
  }

  for (const duplicate of scope.duplicates) {
    issues.push({
      id: id(`duplicate|${duplicate}`),
      severity: "warning",
      title: "Two config files in one place",
      detail: `${contractHome(duplicate)} sits next to this file. Keep only one so it's clear which settings apply.`,
      scope,
    });
  }

  const outdated = findDeprecated(schema, doc.data);
  const outdatedLabels = new Set(outdated.map((u) => u.label));
  for (const usage of outdated) {
    const group = groupForKey(String(usage.path[0]));
    issues.push({
      id: id(`outdated|${usage.label}`),
      severity: "warning",
      title: `Outdated: ${usage.label}`,
      detail: usage.replacement
        ? `Deprecated in OpenCode V2. Use \`${usage.replacement}\` instead.`
        : "Deprecated in OpenCode V2 with no direct replacement.",
      scope,
      path: usage.path,
      fix: writable && group ? { type: "migrate", groups: [group.id] } : undefined,
    });
  }

  for (const problem of validateConfig(schema, doc.data).issues) {
    // Problems inside outdated keys disappear with the migration; don't report them twice.
    if ([...outdatedLabels].some((label) => problem.label === label || problem.label.startsWith(label + "."))) continue;
    issues.push({
      id: id(`invalid|${problem.label}|${problem.message}`),
      severity: "error",
      title: `Invalid: ${problem.label}`,
      detail: `${problem.message}. OpenCode may refuse to start or ignore this setting.`,
      scope,
      path: problem.path,
    });
  }

  for (const secret of findSecrets(doc.data)) {
    issues.push({
      id: id(`secret|${secret.label}`),
      severity: "warning",
      title: `Plain-text secret: ${secret.label}`,
      detail: `The value (${secret.preview}) is stored in this file. Move it to a private file so the config can be shared or committed safely.`,
      scope,
      path: secret.path,
      fix: writable ? { type: "move-secret", path: secret.path } : undefined,
    });
  }

  if (!("$schema" in doc.data) && writable) {
    issues.push({
      id: id("schema"),
      severity: "info",
      title: "No $schema reference",
      detail: "Adding `$schema` gives you autocomplete and validation when editing the file by hand.",
      scope,
      fix: { type: "add-schema" },
    });
  }
  return issues;
}

const LEGACY_DIRS: Record<string, string> = {
  agent: "agents",
  command: "commands",
  mode: "agents",
  plugin: "plugins",
  skill: "skills",
  theme: "themes",
};

async function isDir(p: string): Promise<boolean> {
  return fs.stat(p).then(
    (s) => s.isDirectory(),
    () => false,
  );
}

/**
 * Singular folder names (`agent/`, `command/`, …) are still read by OpenCode 2.x but the docs use
 * plural names. Suggest renaming when the plural folder doesn't exist yet.
 */
export async function diagnoseLegacyDirs(scope: Scope, configDir: string): Promise<Issue[]> {
  const issues: Issue[] = [];
  for (const [legacy, current] of Object.entries(LEGACY_DIRS)) {
    const from = path.join(configDir, legacy);
    if (!(await isDir(from))) continue;
    const to = path.join(configDir, current);
    const canRename = !(await isDir(to)) && !scope.readOnly;
    issues.push({
      id: `${scope.id}|legacy-dir|${legacy}`,
      severity: "info",
      title: `Legacy folder name: ${legacy}/`,
      detail: canRename
        ? `OpenCode still reads ${contractHome(from)}, but the current name is \`${current}/\`.`
        : `OpenCode still reads ${contractHome(from)}, but the current name is \`${current}/\`, which already exists. Move the files into it by hand.`,
      scope,
      fix: canRename ? { type: "rename-dir", from, to } : undefined,
    });
  }
  return issues;
}

/** Outdated or invalid frontmatter in a scope's markdown agents and commands. */
export async function diagnoseMarkdown(scope: Scope, schema: RootSchema): Promise<Issue[]> {
  const issues: Issue[] = [];
  for (const kind of ["agents", "commands"] as EntityKind[]) {
    const { own } = await listEntities(scope, kind);
    const noun = kind === "agents" ? "Agent" : "Command";
    for (const entity of own) {
      const file = contractHome(entity.file);
      if (entity.error) {
        issues.push({
          id: `${scope.id}|md|${entity.file}|syntax`,
          severity: "error",
          title: `${noun} ${entity.id}: frontmatter error`,
          detail: `${entity.error} in ${file}. OpenCode may skip this file.`,
          scope,
        });
        continue;
      }
      const result = checkEntity(schema, kind, entity.id, entity.frontmatter, entity.body);
      if (result.outdated.length > 0) {
        issues.push({
          id: `${scope.id}|md|${entity.file}|outdated`,
          severity: "warning",
          title: `Outdated: ${noun.toLowerCase()} ${entity.id}`,
          detail: `${file} uses frontmatter deprecated in OpenCode V2: ${result.outdated.map((o) => `\`${o}\``).join(", ")}. Open it with Edit ${noun} to save it in the current format, or edit the file.`,
          scope,
        });
      }
      for (const problem of result.issues) {
        issues.push({
          id: `${scope.id}|md|${entity.file}|${problem.label}|${problem.message}`,
          severity: "error",
          title: `Invalid: ${noun.toLowerCase()} ${entity.id} · ${problem.label}`,
          detail: `${problem.message} in ${file}.`,
          scope,
        });
      }
    }
  }
  return issues;
}

export function sortIssues(issues: Issue[]): Issue[] {
  return [...issues].sort(
    (a, b) => SEVERITY_ORDER.indexOf(a.severity) - SEVERITY_ORDER.indexOf(b.severity) || a.title.localeCompare(b.title),
  );
}
