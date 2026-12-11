import { readFile } from "node:fs/promises";
import { basename, relative } from "node:path";
import { parse as parseYaml, parseAllDocuments } from "yaml";
import { looksBinary } from "../actions/paths";
import { parseEnv } from "./env";
import { languageOf } from "./inspect";
import { buildMatcher, filesToSearch, type SearchOptions } from "./search";

// MARK: Project-wide replace

export interface ReplacePreview {
  path: string;
  count: number;
  /** A few changed lines: line number, before and after. */
  lines: { line: number; before: string; after: string }[];
  newText: string;
}

/** Replaces every match in a text. With regex, $1… in the replacement refer to groups. */
export function replaceInText(
  text: string,
  matcher: RegExp,
  replacement: string,
  regex: boolean,
): { text: string; count: number } {
  const global = new RegExp(matcher.source, matcher.flags.includes("g") ? matcher.flags : `${matcher.flags}g`);
  let count = 0;
  const out = text.replace(global, (...args) => {
    count += 1;
    if (!regex) return replacement;
    const groups = args.slice(1, -2) as string[];
    return replacement.replace(/\$(\d+)|\$&/g, (m, n) =>
      m === "$&" ? (args[0] as string) : (groups[Number(n) - 1] ?? ""),
    );
  });
  return { text: out, count };
}

/** Plans a find-and-replace across files and folders (following .gitignore). Nothing is written. */
export async function planProjectReplace(
  paths: string[],
  find: string,
  replacement: string,
  options: Pick<SearchOptions, "regex" | "caseSensitive" | "wholeWord" | "signal"> & { maxFiles?: number } = {},
): Promise<ReplacePreview[]> {
  if (!find) return [];
  const matcher = buildMatcher(find, options);
  const out: ReplacePreview[] = [];
  for (const path of (await filesToSearch(paths, { signal: options.signal })).slice(0, options.maxFiles ?? 20_000)) {
    const buf = await readFile(path).catch(() => undefined);
    if (!buf || buf.length > 5 * 1024 * 1024 || looksBinary(buf.subarray(0, 8192))) continue;
    const text = buf.toString("utf8");
    const r = replaceInText(text, matcher, replacement, Boolean(options.regex));
    if (r.count === 0) continue;
    const before = text.split("\n");
    const after = r.text.split("\n");
    const lines: ReplacePreview["lines"] = [];
    if (before.length === after.length) {
      for (let i = 0; i < before.length && lines.length < 5; i += 1)
        if (before[i] !== after[i])
          lines.push({ line: i + 1, before: before[i].trim().slice(0, 140), after: after[i].trim().slice(0, 140) });
    }
    out.push({ path, count: r.count, lines, newText: r.text });
  }
  return out;
}

// MARK: Code statistics

const COMMENT_STYLE: Record<string, { line?: string[]; block?: [string, string] }> = {
  c: { line: ["//"], block: ["/*", "*/"] },
  hash: { line: ["#"] },
  sql: { line: ["--"], block: ["/*", "*/"] },
  html: { block: ["<!--", "-->"] },
  lua: { line: ["--"] },
};

const FAMILY: Record<string, keyof typeof COMMENT_STYLE> = {
  TypeScript: "c",
  JavaScript: "c",
  Java: "c",
  Kotlin: "c",
  Swift: "c",
  Go: "c",
  Rust: "c",
  C: "c",
  "C++": "c",
  "C#": "c",
  PHP: "c",
  Dart: "c",
  CSS: "c",
  SCSS: "c",
  Python: "hash",
  Ruby: "hash",
  Shell: "hash",
  YAML: "hash",
  TOML: "hash",
  SQL: "sql",
  HTML: "html",
  Vue: "html",
  XML: "html",
  Lua: "lua",
};

export interface LineCounts {
  code: number;
  comment: number;
  blank: number;
}

export function countLineKinds(text: string, language: string): LineCounts {
  const style = COMMENT_STYLE[FAMILY[language] ?? ""] ?? {};
  const counts: LineCounts = { code: 0, comment: 0, blank: 0 };
  let inBlock = false;
  const lines = text.split("\n");
  if (lines[lines.length - 1] === "") lines.pop();
  for (const raw of lines) {
    const line = raw.trim();
    if (inBlock) {
      counts.comment += 1;
      if (style.block && line.includes(style.block[1])) inBlock = false;
      continue;
    }
    if (!line) counts.blank += 1;
    else if (style.line?.some((p) => line.startsWith(p)) && !(language === "Shell" && line.startsWith("#!")))
      counts.comment += 1;
    else if (style.block && line.startsWith(style.block[0])) {
      counts.comment += 1;
      if (!line.slice(style.block[0].length).includes(style.block[1])) inBlock = true;
    } else counts.code += 1;
  }
  return counts;
}

export interface CodeStats {
  languages: ({ language: string; files: number } & LineCounts)[];
  total: LineCounts & { files: number };
  largest: { path: string; lines: number }[];
}

export async function codeStats(root: string, signal?: AbortSignal): Promise<CodeStats> {
  const langs = new Map<string, { language: string; files: number } & LineCounts>();
  const sizes: { path: string; lines: number }[] = [];
  for (const path of await filesToSearch([root], { signal })) {
    const language = languageOf(basename(path));
    if (!language) continue;
    const text = await readFile(path, "utf8").catch(() => "");
    if (!text || text.length > 2 * 1024 * 1024) continue;
    const c = countLineKinds(text, language);
    const s = langs.get(language) ?? { language, files: 0, code: 0, comment: 0, blank: 0 };
    s.files += 1;
    s.code += c.code;
    s.comment += c.comment;
    s.blank += c.blank;
    langs.set(language, s);
    sizes.push({ path: relative(root, path), lines: c.code + c.comment + c.blank });
  }
  const languages = [...langs.values()].sort((a, b) => b.code - a.code);
  const total = languages.reduce(
    (t, l) => ({
      files: t.files + l.files,
      code: t.code + l.code,
      comment: t.comment + l.comment,
      blank: t.blank + l.blank,
    }),
    {
      files: 0,
      code: 0,
      comment: 0,
      blank: 0,
    },
  );
  return { languages, total, largest: sizes.sort((a, b) => b.lines - a.lines).slice(0, 10) };
}

// MARK: .env comparison and configuration drift

export interface EnvDiff {
  onlyA: string[];
  onlyB: string[];
  different: string[];
  same: string[];
}

/** Compares two .env files by key; values are compared but never returned. */
export function diffEnv(a: string, b: string): EnvDiff {
  const ma = new Map(parseEnv(a).entries.map((e) => [e.key, e.value]));
  const mb = new Map(parseEnv(b).entries.map((e) => [e.key, e.value]));
  const keys = [...new Set([...ma.keys(), ...mb.keys()])].sort();
  return {
    onlyA: keys.filter((k) => ma.has(k) && !mb.has(k)),
    onlyB: keys.filter((k) => mb.has(k) && !ma.has(k)),
    different: keys.filter((k) => ma.has(k) && mb.has(k) && ma.get(k) !== mb.get(k)),
    same: keys.filter((k) => ma.has(k) && mb.has(k) && ma.get(k) === mb.get(k)),
  };
}

export interface DriftEntry {
  path: string;
  kind: "added" | "removed" | "changed";
  from?: string;
  to?: string;
}

const show = (v: unknown) => (typeof v === "string" ? v : JSON.stringify(v)).slice(0, 120);

/** Structural differences between two parsed config documents (JSON or YAML), by key path. */
export function structuralDiff(a: unknown, b: unknown, path = ""): DriftEntry[] {
  if (a === b) return [];
  const isObj = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
  if (isObj(a) && isObj(b)) {
    const out: DriftEntry[] = [];
    for (const k of [...new Set([...Object.keys(a), ...Object.keys(b)])].sort()) {
      const p = path ? `${path}.${k}` : k;
      if (!(k in b)) out.push({ path: p, kind: "removed", from: show(a[k]) });
      else if (!(k in a)) out.push({ path: p, kind: "added", to: show(b[k]) });
      else out.push(...structuralDiff(a[k], b[k], p));
    }
    return out;
  }
  if (Array.isArray(a) && Array.isArray(b)) {
    const out: DriftEntry[] = [];
    for (let i = 0; i < Math.max(a.length, b.length); i += 1) {
      const p = `${path}[${i}]`;
      if (i >= b.length) out.push({ path: p, kind: "removed", from: show(a[i]) });
      else if (i >= a.length) out.push({ path: p, kind: "added", to: show(b[i]) });
      else out.push(...structuralDiff(a[i], b[i], p));
    }
    return out;
  }
  return JSON.stringify(a) === JSON.stringify(b)
    ? []
    : [{ path: path || "(root)", kind: "changed", from: show(a), to: show(b) }];
}

/** Parses JSON or YAML (YAML is a superset, so both go through the YAML parser when JSON fails). */
export function parseConfig(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return parseYaml(text);
  }
}

// MARK: Infrastructure files

export interface InfraFinding {
  title: string;
  detail: string;
  level: "info" | "warning";
}

export function inspectDockerfile(text: string): InfraFinding[] {
  const out: InfraFinding[] = [];
  const lines = text.split("\n").map((l) => l.trim());
  const froms = lines.filter((l) => /^FROM\s/i.test(l)).map((l) => l.split(/\s+/)[1] ?? "");
  for (const f of froms) {
    out.push({ title: "Base image", detail: f, level: "info" });
    if (!f.includes(":") || f.endsWith(":latest"))
      out.push({
        title: "Unpinned base image",
        detail: `${f} can change under you; pin a version or digest`,
        level: "warning",
      });
  }
  if (froms.length > 1) out.push({ title: "Multi-stage build", detail: `${froms.length} stages`, level: "info" });
  for (const l of lines.filter((x) => /^EXPOSE\s/i.test(x)))
    out.push({ title: "Exposes", detail: l.slice(7), level: "info" });
  const user = [...lines].reverse().find((l) => /^USER\s/i.test(l));
  if (!user || /^USER\s+(root|0)\b/i.test(user))
    out.push({ title: "Runs as root", detail: "Add a USER line with a non-root user", level: "warning" });
  if (lines.some((l) => /^ADD\s+https?:/i.test(l)))
    out.push({ title: "ADD from a URL", detail: "Prefer RUN curl with a checksum, or COPY", level: "warning" });
  if (lines.some((l) => /apt-get install/.test(l) && !/--no-install-recommends/.test(l)))
    out.push({
      title: "apt-get without --no-install-recommends",
      detail: "Images get larger than needed",
      level: "warning",
    });
  if (lines.some((l) => /^(ENV|ARG)\s+\w*(SECRET|PASSWORD|TOKEN|KEY)\w*[= ]/i.test(l)))
    out.push({
      title: "Secret in ENV or ARG",
      detail: "Build args and env values end up in the image; use build secrets",
      level: "warning",
    });
  if (!lines.some((l) => /^HEALTHCHECK\s/i.test(l)))
    out.push({ title: "No HEALTHCHECK", detail: "Orchestrators can't tell when it's ready", level: "info" });
  return out;
}

export function inspectCompose(doc: unknown): InfraFinding[] {
  const out: InfraFinding[] = [];
  const services = (doc as { services?: Record<string, Record<string, unknown>> })?.services ?? {};
  for (const [name, s] of Object.entries(services)) {
    const image = typeof s.image === "string" ? s.image : s.build ? "(built here)" : "?";
    out.push({
      title: `Service ${name}`,
      detail: [image, Array.isArray(s.ports) ? `ports ${s.ports.join(", ")}` : ""].filter(Boolean).join(" · "),
      level: "info",
    });
    if (typeof s.image === "string" && (!s.image.includes(":") || s.image.endsWith(":latest")))
      out.push({ title: `${name}: unpinned image`, detail: s.image, level: "warning" });
    if (s.privileged === true)
      out.push({ title: `${name}: privileged`, detail: "Has full access to the host", level: "warning" });
    const env = s.environment;
    const values = Array.isArray(env)
      ? env.map(String)
      : env && typeof env === "object"
        ? Object.entries(env).map(([k, v]) => `${k}=${String(v)}`)
        : [];
    if (values.some((v) => /(SECRET|PASSWORD|TOKEN|KEY)\w*=(?!\$\{)[^\s]{4,}/i.test(v)))
      out.push({
        title: `${name}: secret in environment`,
        detail: "Use an env_file or secrets instead of literal values",
        level: "warning",
      });
  }
  return out;
}

export function inspectKubernetes(text: string): InfraFinding[] {
  const out: InfraFinding[] = [];
  for (const d of parseAllDocuments(text)) {
    const doc = d.toJS() as Record<string, unknown> | null;
    if (!doc || typeof doc !== "object") continue;
    const kind = String(doc.kind ?? "?");
    const meta = (doc.metadata ?? {}) as { name?: string; namespace?: string };
    out.push({
      title: `${kind} ${meta.name ?? ""}`.trim(),
      detail: meta.namespace ? `namespace ${meta.namespace}` : "default namespace",
      level: "info",
    });
    const spec = (doc.spec ?? {}) as Record<string, unknown>;
    const pod = ((spec.template as { spec?: unknown } | undefined)?.spec ?? (kind === "Pod" ? spec : undefined)) as
      { containers?: Record<string, unknown>[] } | undefined;
    for (const c of pod?.containers ?? []) {
      const image = String(c.image ?? "");
      if (!image.includes(":") || image.endsWith(":latest"))
        out.push({ title: `${c.name}: unpinned image`, detail: image, level: "warning" });
      const res = c.resources as { limits?: unknown; requests?: unknown } | undefined;
      if (!res?.limits)
        out.push({ title: `${c.name}: no resource limits`, detail: "Set CPU and memory limits", level: "warning" });
      if (!c.readinessProbe && !c.livenessProbe)
        out.push({ title: `${c.name}: no probes`, detail: "Add readiness and liveness probes", level: "info" });
      if ((c.securityContext as { privileged?: boolean } | undefined)?.privileged)
        out.push({ title: `${c.name}: privileged`, detail: "Has full access to the node", level: "warning" });
    }
    if (typeof spec.replicas === "number")
      out.push({ title: `${meta.name}: replicas`, detail: String(spec.replicas), level: "info" });
  }
  return out;
}

export function inspectTerraform(text: string): InfraFinding[] {
  const out: InfraFinding[] = [];
  const count = (re: RegExp) => [...text.matchAll(re)].map((m) => m.slice(1).join("."));
  for (const p of count(/^\s*provider\s+"([^"]+)"/gm)) out.push({ title: "Provider", detail: p, level: "info" });
  const resources = count(/^\s*resource\s+"([^"]+)"\s+"([^"]+)"/gm);
  if (resources.length)
    out.push({ title: `${resources.length} resources`, detail: resources.slice(0, 12).join(", "), level: "info" });
  const vars = count(/^\s*variable\s+"([^"]+)"/gm);
  if (vars.length) out.push({ title: `${vars.length} variables`, detail: vars.join(", "), level: "info" });
  const modules = count(/^\s*module\s+"([^"]+)"/gm);
  if (modules.length) out.push({ title: "Modules", detail: modules.join(", "), level: "info" });
  if (/^\s*(access_key|secret_key|password|token)\s*=\s*"[^$"][^"]*"/m.test(text))
    out.push({
      title: "Hard-coded credential",
      detail: "Use variables marked sensitive, or a secrets manager",
      level: "warning",
    });
  if (/cidr_blocks\s*=\s*\[\s*"0\.0\.0\.0\/0"\s*\]/.test(text))
    out.push({ title: "Open to the internet", detail: "A rule allows 0.0.0.0/0", level: "warning" });
  if (resources.length && !/required_version|required_providers/.test(text))
    out.push({ title: "No version constraints", detail: "Pin Terraform and provider versions", level: "info" });
  return out;
}

export function infraKind(
  name: string,
  text: string,
): "dockerfile" | "compose" | "kubernetes" | "terraform" | undefined {
  if (/^(Dockerfile|Containerfile)(\..+)?$|\.dockerfile$/i.test(name)) return "dockerfile";
  if (/\.tf$|\.tfvars$/.test(name)) return "terraform";
  if (/^(docker-)?compose(\.[\w-]+)?\.ya?ml$/i.test(name)) return "compose";
  if (/\.ya?ml$/i.test(name) && /^\s*apiVersion:/m.test(text) && /^\s*kind:/m.test(text)) return "kubernetes";
  return undefined;
}

export function inspectInfra(name: string, text: string): InfraFinding[] {
  switch (infraKind(name, text)) {
    case "dockerfile":
      return inspectDockerfile(text);
    case "compose":
      return inspectCompose(parseYaml(text));
    case "kubernetes":
      return inspectKubernetes(text);
    case "terraform":
      return inspectTerraform(text);
    default:
      return [];
  }
}

// MARK: Logs

export interface LogReport {
  lines: number;
  levels: Record<string, number>;
  first?: string;
  last?: string;
  /** Lines per hour ("2024-05-01 13" → count). */
  perHour: [string, number][];
  /** Most frequent messages with numbers and ids collapsed. */
  top: { message: string; count: number; level?: string }[];
  jsonLines: number;
}

const LEVEL = /\b(FATAL|CRITICAL|ERROR|ERR|WARN(?:ING)?|INFO|DEBUG|TRACE)\b/i;
const STAMP = /(\d{4}-\d{2}-\d{2})[T ](\d{2}):\d{2}(?::\d{2})?/;

function normalizeLevel(l: string): string {
  const u = l.toUpperCase();
  return u === "ERR" ? "ERROR" : u === "WARNING" ? "WARN" : u === "CRITICAL" ? "FATAL" : u;
}

/** Counts log levels, a per-hour timeline and the most common messages. Works with plain and JSON lines. */
export function analyzeLog(text: string): LogReport {
  const levels: Record<string, number> = {};
  const hours = new Map<string, number>();
  const messages = new Map<string, { count: number; level?: string }>();
  let first: string | undefined;
  let last: string | undefined;
  let jsonLines = 0;
  let lines = 0;
  for (const raw of text.split("\n")) {
    if (!raw.trim()) continue;
    lines += 1;
    let level: string | undefined;
    let message = raw;
    let stamp: string | undefined;
    if (raw.trimStart().startsWith("{")) {
      try {
        const j = JSON.parse(raw) as Record<string, unknown>;
        jsonLines += 1;
        level =
          typeof (j.level ?? j.severity ?? j.lvl) === "string" ? String(j.level ?? j.severity ?? j.lvl) : undefined;
        message = String(j.msg ?? j.message ?? raw);
        stamp = String(j.time ?? j.timestamp ?? j.ts ?? "");
      } catch {
        // not JSON after all
      }
    }
    level ??= LEVEL.exec(raw)?.[1];
    const m = STAMP.exec(stamp || raw);
    if (m) {
      const key = `${m[1]} ${m[2]}`;
      hours.set(key, (hours.get(key) ?? 0) + 1);
      first ??= m[0];
      last = m[0];
    }
    const lv = level ? normalizeLevel(level) : undefined;
    if (lv) levels[lv] = (levels[lv] ?? 0) + 1;
    const key = message
      .replace(STAMP, "")
      .replace(/\b[0-9a-f]{8,}\b|\b[0-9a-f-]{36}\b/gi, "<id>")
      .replace(/\d+(\.\d+)?/g, "<n>")
      .replace(LEVEL, "")
      .replace(/^[\s:[\]\-|]+/, "")
      .trim()
      .slice(0, 160);
    if (key) {
      const e = messages.get(key) ?? { count: 0, level: lv };
      e.count += 1;
      messages.set(key, e);
    }
  }
  return {
    lines,
    levels,
    first,
    last,
    perHour: [...hours.entries()].sort((a, b) => a[0].localeCompare(b[0])),
    top: [...messages.entries()]
      .sort((a, b) => b[1].count - a[1].count)
      .slice(0, 15)
      .map(([message, v]) => ({ message, count: v.count, level: v.level })),
    jsonLines,
  };
}

/** JSON log lines as CSV, with a column for every field seen. */
export function jsonLinesToCsv(text: string): string {
  const rows: Record<string, unknown>[] = [];
  for (const line of text.split("\n")) {
    if (!line.trim().startsWith("{")) continue;
    try {
      rows.push(JSON.parse(line) as Record<string, unknown>);
    } catch {
      // skip
    }
  }
  const cols = [...new Set(rows.flatMap((r) => Object.keys(r)))];
  const cell = (v: unknown) => {
    const s = v === undefined || v === null ? "" : typeof v === "object" ? JSON.stringify(v) : String(v);
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  return [cols.join(","), ...rows.map((r) => cols.map((c) => cell(r[c])).join(","))].join("\n") + "\n";
}
