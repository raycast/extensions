import { execFile } from "node:child_process";
import { promisify } from "node:util";

const execFileAsync = promisify(execFile);

export async function exec(
  bin: string,
  args: string[],
  options: { cwd?: string; timeout?: number; maxBuffer?: number } = {},
): Promise<string> {
  const { stdout } = await execFileAsync(bin, args, {
    cwd: options.cwd,
    timeout: options.timeout ?? 20_000,
    maxBuffer: options.maxBuffer ?? 64 * 1024 * 1024,
    encoding: "utf8",
  });
  return stdout;
}

export async function sqliteJson<T = Record<string, unknown>>(
  db: string,
  sql: string,
): Promise<T[]> {
  const out = await exec("/usr/bin/sqlite3", ["-json", db, sql], {
    timeout: 25_000,
  });
  const trimmed = out.trim();
  if (!trimmed) return [];
  return JSON.parse(trimmed) as T[];
}

export function sqlString(value: string): string {
  return `'${value.replace(/'/g, "''")}'`;
}

export function sqlLike(value: string): string {
  return sqlString(
    value.replace(/\\/g, "\\\\").replace(/%/g, "\\%").replace(/_/g, "\\_"),
  );
}

export function toMs(value: unknown): number {
  if (typeof value === "number" && Number.isFinite(value)) {
    return value < 1_000_000_000_000 ? value * 1000 : value;
  }
  if (typeof value === "string" && value.trim()) {
    const numeric = Number(value);
    if (Number.isFinite(numeric)) return toMs(numeric);
    const parsed = Date.parse(value);
    if (Number.isFinite(parsed)) return parsed;
  }
  return 0;
}

export function collapse(value: string): string {
  return value
    .replace(/\r/g, "")
    .replace(/[ \t]+/g, " ")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

export function truncate(value: string, max = 96): string {
  const clean = collapse(value).replace(/\s+/g, " ");
  return clean.length > max ? `${clean.slice(0, max - 1)}…` : clean;
}

export function projectName(path: string): string {
  if (!path) return "(unknown project)";
  const parts = path.replace(/\/+$/, "").split("/");
  return parts[parts.length - 1] || path;
}

export function formatRelative(ms: number): string {
  if (!ms) return "";
  const diff = Date.now() - ms;
  if (diff < 60_000) return "just now";
  if (diff < 3_600_000) return `${Math.floor(diff / 60_000)}m ago`;
  if (diff < 86_400_000) return `${Math.floor(diff / 3_600_000)}h ago`;
  if (diff < 172_800_000) return "yesterday";
  if (diff < 2_592_000_000) return `${Math.floor(diff / 86_400_000)}d ago`;
  const date = new Date(ms);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

export function formatDateTime(ms: number): string {
  if (!ms) return "Unknown";
  const d = new Date(ms);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export function stripLeadingTags(text: string): string {
  let out = text.trim();
  for (let i = 0; i < 4; i += 1) {
    const next = out
      .replace(/^<([a-zA-Z][\w:-]*)[^>]*>[\s\S]*?<\/\1>\s*/, "")
      .trim();
    if (next === out) break;
    out = next;
  }
  return out;
}

export function messageText(message: unknown): string {
  if (!message) return "";
  if (typeof message === "string") return message;
  if (Array.isArray(message))
    return message.map(blockText).filter(Boolean).join("\n");
  if (typeof message === "object") {
    const value = message as Record<string, unknown>;
    if (typeof value.text === "string") return value.text;
    if (typeof value.content === "string") return value.content;
    if (Array.isArray(value.content))
      return value.content.map(blockText).filter(Boolean).join("\n");
    if (value.message) return messageText(value.message);
  }
  return "";
}

function blockText(block: unknown): string {
  if (!block) return "";
  if (typeof block === "string") return block;
  if (typeof block === "object") {
    const value = block as Record<string, unknown>;
    if (typeof value.text === "string") return value.text;
    if (typeof value.content === "string" || Array.isArray(value.content))
      return messageText(value);
  }
  return "";
}

export function snippetAround(
  text: string,
  query: string,
  radius = 120,
): string | undefined {
  if (!query) return undefined;
  const haystack = text.toLowerCase();
  const needle = query.toLowerCase();
  const index = haystack.indexOf(needle);
  if (index < 0) return undefined;
  const start = Math.max(0, index - radius);
  const end = Math.min(text.length, index + needle.length + radius);
  const prefix = start > 0 ? "…" : "";
  const suffix = end < text.length ? "…" : "";
  const raw = text.slice(start, end);
  const normalized = raw
    .replace(/\\r\\n|\\n/g, "\n")
    .replace(/\\t/g, "\t")
    .replace(/\\"/g, '"');
  return `${prefix}${collapse(normalized)}${suffix}`;
}
