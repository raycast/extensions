import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import type { JsonObject } from "./config-file";
import { listMarkdownEntities, MarkdownEntity, parseMarkdown } from "./markdown";
import { migrateAgent, migrateCommand } from "./migrations";
import { globalConfigDir, PathEnv } from "./paths";
import { findDeprecated, RootSchema } from "./schema";
import type { Scope } from "./scope";
import { validateConfig, ValidationIssue } from "./validate";

/** Where markdown agents, commands and skills live for a scope, and how they are checked. */

export type EntityKind = "agents" | "commands";

const LEGACY: Record<EntityKind, string> = { agents: "agent", commands: "command" };

/** Base folder for a scope's markdown entities: the global config dir or `<project>/.opencode`. */
export function entityBase(scope: Scope, options: PathEnv = {}): string {
  return scope.projectDir ? path.join(scope.projectDir, ".opencode") : globalConfigDir(options);
}

/** Folders read for a scope, current name first. New files go into the first one. */
export function entityDirs(scope: Scope, kind: EntityKind, options: PathEnv = {}): string[] {
  const base = entityBase(scope, options);
  return [path.join(base, kind), path.join(base, LEGACY[kind])];
}

/** Folders of the global config, shown as inherited in project scopes. */
export function globalEntityDirs(kind: EntityKind, options: PathEnv = {}): string[] {
  const base = globalConfigDir(options);
  return [path.join(base, kind), path.join(base, LEGACY[kind])];
}

export async function listEntities(scope: Scope, kind: EntityKind, options: PathEnv = {}) {
  const own = await listMarkdownEntities(entityDirs(scope, kind, options));
  const inherited = scope.projectDir ? await listMarkdownEntities(globalEntityDirs(kind, options)) : [];
  return { own, inherited };
}

/**
 * The config an entity's markdown file stands for, so it can be checked with the config schema.
 * Agents: frontmatter + body as `system`. Commands: frontmatter + body as `template`.
 */
export function entityAsConfig(kind: EntityKind, id: string, frontmatter: JsonObject, body: string): JsonObject {
  const entry: JsonObject = { ...frontmatter };
  delete entry.name;
  if (kind === "agents") {
    if (body.trim()) entry.system = body.trim();
  } else {
    entry.template = body.trim();
  }
  return { [kind]: { [id]: entry } };
}

/** V1 frontmatter keys that V2 no longer accepts; `modernFrontmatter` converts them. */
const LEGACY_KEYS: Record<EntityKind, string[]> = {
  agents: ["variant", "temperature", "top_p", "prompt", "tools", "permission", "maxSteps", "disable", "options"],
  commands: ["variant", "subtask"],
};

/** Keys the V2 conversion produces or carries over; anything else is kept as it is. */
const CONVERTED_KEYS: Record<EntityKind, string[]> = {
  agents: [...LEGACY_KEYS.agents, "model", "system", "request", "permissions", "steps", "disabled", "description"],
  commands: [...LEGACY_KEYS.commands, "model", "subagent"],
};

export function legacyKeys(kind: EntityKind, frontmatter: JsonObject): string[] {
  return LEGACY_KEYS[kind].filter((key) => key in frontmatter);
}

/**
 * Frontmatter with V1 keys converted to V2 (e.g. `permission`/`tools` → `permissions` rules,
 * `maxSteps` → `steps`), using the same conversion as config migration. `name` and keys the
 * conversion doesn't know are kept. The body stays the prompt or template.
 */
export function modernFrontmatter(kind: EntityKind, frontmatter: JsonObject): JsonObject {
  if (legacyKeys(kind, frontmatter).length === 0) return { ...frontmatter };
  const converted = kind === "agents" ? migrateAgent(frontmatter, "", []) : migrateCommand({ ...frontmatter }, "", []);
  if (kind === "agents") delete converted.system;
  for (const [key, value] of Object.entries(frontmatter)) {
    if (!CONVERTED_KEYS[kind].includes(key) && !(key in converted)) converted[key] = value;
  }
  return converted;
}

export function checkEntity(
  schema: RootSchema,
  kind: EntityKind,
  id: string,
  frontmatter: JsonObject,
  body: string,
): { issues: ValidationIssue[]; outdated: string[] } {
  const config = entityAsConfig(kind, id, frontmatter, body);
  const prefix = `${kind}.${id}.`;
  const strip = (label: string) => (label.startsWith(prefix) ? label.slice(prefix.length) : label);
  const outdated = [
    ...findDeprecated(schema, config).map((u) => strip(u.label)),
    ...legacyKeys(kind, frontmatter).filter((key) => !(kind === "commands" && key === "subtask")),
  ];
  const issues = validateConfig(schema, config)
    .issues.filter((i) => !outdated.some((o) => strip(i.label) === o || strip(i.label).startsWith(o + ".")))
    .map((i) => ({ ...i, label: strip(i.label) }));
  return { issues, outdated };
}

// ---------------------------------------------------------------------------------------------
// Skills
// ---------------------------------------------------------------------------------------------

export interface Skill {
  id: string;
  file: string;
  /** Folder the skill was found under. */
  root: string;
  name?: string;
  description?: string;
  /** False when hidden from the model (`opencode/autoinvoke: false` or `disable-model-invocation`). */
  autoInvoke: boolean;
  error?: string;
}

export interface SkillRoot {
  dir: string;
  label: string;
  /** True for the folder new skills are created in. */
  primary: boolean;
}

export function skillRoots(scope: Scope, options: PathEnv = {}): SkillRoot[] {
  const home = options.home ?? os.homedir();
  if (scope.projectDir) {
    const dir = scope.projectDir;
    return [
      { dir: path.join(dir, ".opencode", "skills"), label: ".opencode/skills", primary: true },
      { dir: path.join(dir, ".opencode", "skill"), label: ".opencode/skill", primary: false },
      { dir: path.join(dir, ".claude", "skills"), label: ".claude/skills", primary: false },
      { dir: path.join(dir, ".agents", "skills"), label: ".agents/skills", primary: false },
    ];
  }
  const base = globalConfigDir(options);
  return [
    { dir: path.join(base, "skills"), label: "OpenCode", primary: true },
    { dir: path.join(base, "skill"), label: "OpenCode (skill/)", primary: false },
    { dir: path.join(home, ".claude", "skills"), label: "~/.claude/skills", primary: false },
    { dir: path.join(home, ".agents", "skills"), label: "~/.agents/skills", primary: false },
  ];
}

function autoInvoke(frontmatter: JsonObject): boolean {
  const metadata = frontmatter.metadata as JsonObject | undefined;
  const flag = metadata?.["opencode/autoinvoke"];
  if (typeof flag === "boolean") return flag;
  return frontmatter["disable-model-invocation"] !== true;
}

function toSkill(entity: MarkdownEntity, id: string): Skill {
  const fm = entity.frontmatter;
  return {
    id,
    file: entity.file,
    root: entity.root,
    name: typeof fm.name === "string" ? fm.name : undefined,
    description: typeof fm.description === "string" ? fm.description : undefined,
    autoInvoke: autoInvoke(fm),
    error: entity.error,
  };
}

/** Skills in one folder: `<id>/SKILL.md` (nested groups allowed) or flat `<id>.md`. */
export async function listSkills(root: string): Promise<Skill[]> {
  const entities = await listMarkdownEntities([root]);
  const skills: Skill[] = [];
  for (const entity of entities) {
    const parts = entity.id.split("/");
    const last = parts[parts.length - 1];
    if (last.toUpperCase() === "SKILL" && parts.length >= 2) skills.push(toSkill(entity, parts[parts.length - 2]));
    else if (parts.length === 1) skills.push(toSkill(entity, last));
  }
  return skills.sort((a, b) => a.id.localeCompare(b.id));
}

export function skillTemplate(id: string, description: string): string {
  return [
    "---",
    `name: ${id}`,
    `description: ${JSON.stringify(description || `Describe when the model should use ${id}`)}`,
    "---",
    "",
    `# ${id}`,
    "",
    "Write the instructions for this skill here.",
    "",
  ].join("\n");
}

export async function readMarkdownFile(file: string) {
  return parseMarkdown(await fs.readFile(file, "utf8"));
}
