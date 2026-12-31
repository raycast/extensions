import { promises as fs } from "node:fs";
import { basename, join } from "node:path";
import { CLI_PROJECTS_DIR, RIPGREP_CANDIDATES } from "./paths";
import type { LoadOptions, SessionItem } from "./types";
import {
  collapse,
  exec,
  messageText,
  snippetAround,
  stripLeadingTags,
  toMs,
  truncate,
} from "./util";

interface CachedMeta {
  mtimeMs: number;
  size: number;
  item: SessionItem;
}

const metaCache = new Map<string, CachedMeta>();

async function listJsonlFiles(
  dir: string,
  includeSubagents: boolean,
  out: string[] = [],
): Promise<string[]> {
  let entries;
  try {
    entries = await fs.readdir(dir, { withFileTypes: true });
  } catch {
    return out;
  }
  for (const entry of entries) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) {
      if (!includeSubagents && entry.name === "subagents") continue;
      await listJsonlFiles(full, includeSubagents, out);
    } else if (entry.isFile() && entry.name.endsWith(".jsonl")) {
      if (!includeSubagents && /^agent-/.test(entry.name)) continue;
      out.push(full);
    }
  }
  return out;
}

async function readRange(
  file: string,
  start: number,
  length: number,
): Promise<string> {
  const handle = await fs.open(file, "r");
  try {
    const buffer = Buffer.alloc(length);
    const { bytesRead } = await handle.read(buffer, 0, length, start);
    return buffer.subarray(0, bytesRead).toString("utf8");
  } finally {
    await handle.close();
  }
}

function parseLines(text: string): Record<string, unknown>[] {
  const out: Record<string, unknown>[] = [];
  for (const line of text.split("\n")) {
    if (!line.trim()) continue;
    try {
      const value = JSON.parse(line);
      if (value && typeof value === "object")
        out.push(value as Record<string, unknown>);
    } catch {
      // Partial first/last line from a range read.
    }
  }
  return out;
}

function firstUserText(record: Record<string, unknown>): string {
  const human = record.humanInput as { text?: unknown } | undefined;
  if (human && typeof human.text === "string" && human.text.trim())
    return human.text;
  return messageText(record.message);
}

function isToolResult(record: Record<string, unknown>): boolean {
  return (
    Boolean(record.toolUseResult) ||
    typeof record.sourceToolAssistantUUID === "string"
  );
}

function cleanTitle(value: string): string {
  const objective = value.match(
    /<untrusted_objective>([\s\S]*?)<\/untrusted_objective>/,
  );
  const withoutCmdBody = (objective ? objective[1] : value).replace(
    /\n\s*---\s*Qoder Command:[\s\S]*$/,
    "",
  );
  const cleaned = collapse(stripLeadingTags(withoutCmdBody))
    .replace(/^(?:\[Image[^\]]*\]\s*)+/i, "")
    .replace(/^#{1,6}\s*Objective\s+/i, "")
    .replace(/^#{1,6}\s*/, "")
    .replace(/^\/[a-zA-Z0-9_:-]+\s+/, "");
  return truncate(cleaned, 96);
}

function isHumanPromptText(text: string): boolean {
  const t = text.trim();
  return (
    Boolean(t) &&
    !t.startsWith("<system-reminder") &&
    !t.startsWith("This session is being continued")
  );
}

let aiTitleCache: { at: number; map: Map<string, string> } | undefined;

async function loadAiTitles(): Promise<Map<string, string>> {
  if (aiTitleCache && Date.now() - aiTitleCache.at < 15_000)
    return aiTitleCache.map;
  const map = new Map<string, string>();
  const rg = await findRipgrep();
  if (rg) {
    try {
      const stdout = await exec(
        rg,
        [
          "--no-heading",
          "--color",
          "never",
          "--with-filename",
          "--glob",
          "*.jsonl",
          "--fixed-strings",
          "--",
          '"aiTitle"',
          CLI_PROJECTS_DIR,
        ],
        { timeout: 10_000 },
      );
      for (const line of stdout.split("\n")) {
        const sep = line.indexOf(":");
        if (sep <= 0) continue;
        const file = line.slice(0, sep);
        try {
          const record = JSON.parse(line.slice(sep + 1));
          if (
            record.type === "ai-title" &&
            typeof record.aiTitle === "string" &&
            record.aiTitle.trim()
          ) {
            map.set(file, record.aiTitle.trim());
          }
        } catch {
          // Ignore malformed line.
        }
      }
    } catch {
      // Fall back to cleaned first prompt when ripgrep fails.
    }
  }
  aiTitleCache = { at: Date.now(), map };
  return map;
}

async function buildItem(
  file: string,
  mtimeMs: number,
  size: number,
): Promise<SessionItem> {
  const headLength = Math.min(size, 256 * 1024);
  const head = await readRange(file, 0, headLength);
  let cwd = "";
  let sessionId = "";
  let firstUser = "";
  let firstTimestamp = 0;
  let lastPrompt = "";
  let lastUserText = "";

  for (const record of parseLines(head)) {
    if (typeof record.cwd === "string" && !cwd) cwd = record.cwd;
    if (Array.isArray(record.directories) && !cwd) {
      const first = record.directories.find(
        (value) => typeof value === "string",
      );
      if (typeof first === "string") cwd = first;
    }
    if (typeof record.sessionId === "string" && !sessionId)
      sessionId = record.sessionId;
    if (record.type === "user" && !isToolResult(record)) {
      const text = firstUserText(record);
      if (isHumanPromptText(text)) {
        if (!firstUser) {
          firstUser = text;
          firstTimestamp = toMs(record.timestamp);
        }
        lastUserText = text;
      }
    }
    if (
      record.type === "last-prompt" &&
      typeof record.lastPrompt === "string"
    ) {
      lastPrompt = record.lastPrompt;
    }
  }

  if (size > headLength) {
    const tailLength = Math.min(size, 128 * 1024);
    const tail = await readRange(file, size - tailLength, tailLength);
    for (const record of parseLines(tail)) {
      if (typeof record.cwd === "string" && !cwd) cwd = record.cwd;
      if (typeof record.sessionId === "string" && !sessionId)
        sessionId = record.sessionId;
      if (record.type === "user" && !isToolResult(record)) {
        const text = firstUserText(record);
        if (isHumanPromptText(text)) lastUserText = text;
      }
      if (
        record.type === "last-prompt" &&
        typeof record.lastPrompt === "string"
      ) {
        lastPrompt = record.lastPrompt;
      }
    }
  }

  const id = sessionId || basename(file, ".jsonl");
  const title =
    cleanTitle(firstUser) ||
    cleanTitle(lastPrompt) ||
    `Session ${id.slice(0, 8)}`;
  const lastText = cleanTitle(lastPrompt || lastUserText);

  return {
    id,
    title,
    projectPath: cwd,
    projectName: cwd ? basename(cwd) || cwd : "(unknown folder)",
    source: "cli",
    sources: ["cli"],
    updatedAt: mtimeMs || firstTimestamp,
    transcriptPath: file,
    resumable: true,
    ...(lastText ? { lastPrompt: lastText } : {}),
  };
}

export async function listCliSessions(
  options: LoadOptions,
): Promise<SessionItem[]> {
  const files = await listJsonlFiles(
    CLI_PROJECTS_DIR,
    options.includeSubagents,
  );
  const aiTitles = await loadAiTitles();
  const items: SessionItem[] = [];

  for (const file of files) {
    try {
      const stat = await fs.stat(file);
      const cached = metaCache.get(file);
      let base: SessionItem;
      if (
        cached &&
        cached.mtimeMs === stat.mtimeMs &&
        cached.size === stat.size
      ) {
        base = { ...cached.item };
      } else {
        base = await buildItem(file, stat.mtimeMs, stat.size);
        metaCache.set(file, {
          mtimeMs: stat.mtimeMs,
          size: stat.size,
          item: base,
        });
      }
      const aiTitle = aiTitles.get(file);
      items.push(aiTitle ? { ...base, title: truncate(aiTitle, 96) } : base);
    } catch {
      // Ignore unreadable sessions.
    }
  }

  return items.sort((a, b) => b.updatedAt - a.updatedAt);
}

async function findRipgrep(): Promise<string | undefined> {
  for (const candidate of RIPGREP_CANDIDATES) {
    try {
      await fs.access(candidate);
      return candidate;
    } catch {
      // keep looking
    }
  }
  return undefined;
}

async function ripgrepFiles(
  query: string,
  includeSubagents: boolean,
): Promise<string[]> {
  const rg = await findRipgrep();
  if (!rg) return [];
  const args = [
    "--files-with-matches",
    "--fixed-strings",
    "--ignore-case",
    "--glob",
    "*.jsonl",
    ...(!includeSubagents ? ["--glob", "!**/subagents/**"] : []),
    "--",
    query,
    CLI_PROJECTS_DIR,
  ];
  try {
    const stdout = await exec(rg, args, { timeout: 8000 });
    return stdout.split("\n").filter(Boolean);
  } catch (error) {
    const stdout = (error as { stdout?: string }).stdout;
    return typeof stdout === "string" ? stdout.split("\n").filter(Boolean) : [];
  }
}

function userPromptText(records: Record<string, unknown>[]): string {
  const parts: string[] = [];
  for (const record of records) {
    if (record.type !== "user" || isToolResult(record)) continue;
    const text = firstUserText(record);
    if (text.trim()) parts.push(text);
  }
  return parts.join("\n");
}

async function snippetForFile(
  file: string,
  query: string,
): Promise<string | undefined> {
  try {
    const stat = await fs.stat(file);
    if (stat.size > 64 * 1024 * 1024) return undefined;
    const raw = await fs.readFile(file, "utf8");
    return snippetAround(userPromptText(parseLines(raw)), query);
  } catch {
    return undefined;
  }
}

export async function searchCliSessions(
  query: string,
  options: LoadOptions,
): Promise<SessionItem[]> {
  const all = await listCliSessions(options);
  const needle = query.toLowerCase();
  const metaMatches = new Map<string, SessionItem>();

  for (const item of all) {
    if (
      item.title.toLowerCase().includes(needle) ||
      item.projectPath.toLowerCase().includes(needle)
    ) {
      metaMatches.set(item.transcriptPath ?? item.id, item);
    }
  }

  const files =
    query.length >= 2
      ? await ripgrepFiles(query, options.includeSubagents)
      : [];
  const results: SessionItem[] = [...metaMatches.values()];

  for (const file of files) {
    if (metaMatches.has(file)) continue;
    const existing = all.find((item) => item.transcriptPath === file);
    if (!existing) continue;
    const snippet = await snippetForFile(file, query);
    results.push({ ...existing, snippet });
    if (results.length >= 120) break;
  }

  return results.sort((a, b) => b.updatedAt - a.updatedAt);
}

export async function getCliTranscript(
  file: string,
  title?: string,
): Promise<string> {
  const raw = await fs.readFile(file, "utf8");
  const records = parseLines(raw);
  let cwd = "";
  let id = basename(file, ".jsonl");
  const lines: string[] = [];

  for (const record of records) {
    if (typeof record.cwd === "string" && !cwd) cwd = record.cwd;
    if (typeof record.sessionId === "string" && !id) id = record.sessionId;
    if (record.type === "user") {
      if (isToolResult(record)) continue;
      const text = collapse(firstUserText(record));
      if (text) lines.push(`## User\n\n${text}`);
    } else if (record.type === "assistant") {
      const text = collapse(messageText(record.message));
      if (text) lines.push(`## Assistant\n\n${text}`);
    }
    if (lines.join("\n").length > 160_000) {
      lines.push("… (truncated)");
      break;
    }
  }

  return [
    `# ${title ?? "Session"}`,
    "",
    `- Session: \`${id}\``,
    cwd ? `- Project: \`${cwd}\`` : null,
    `- File: \`${file}\``,
    "",
    "---",
    "",
    lines.join("\n\n") || "(empty transcript)",
  ]
    .filter((line) => line !== null)
    .join("\n");
}
