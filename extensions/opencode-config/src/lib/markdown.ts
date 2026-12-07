import fs from "node:fs/promises";
import path from "node:path";
import { Document, isMap, parseDocument } from "yaml";
import type { JsonObject } from "./config-file";

/**
 * Markdown-defined agents, commands and skills: YAML frontmatter plus a body. Edits go through the
 * YAML document API so comments and key order in the frontmatter survive.
 */

export interface MarkdownFile {
  frontmatter: JsonObject;
  body: string;
  /** Raw frontmatter text, without the `---` fences. Undefined when the file has none. */
  frontmatterText?: string;
  error?: string;
}

const FENCE = /^---[ \t]*\r?\n([\s\S]*?)\r?\n?^---[ \t]*(?:\r?\n|$)/m;

export function parseMarkdown(text: string): MarkdownFile {
  const match = text.startsWith("---") ? FENCE.exec(text) : null;
  if (!match || match.index !== 0) return { frontmatter: {}, body: text };
  const frontmatterText = match[1];
  const body = text.slice(match[0].length).replace(/^\r?\n/, "");
  const doc = parseDocument(frontmatterText);
  if (doc.errors.length > 0) {
    return { frontmatter: {}, body, frontmatterText, error: doc.errors[0].message.split("\n")[0] };
  }
  const value = doc.toJS() as unknown;
  const frontmatter = value && typeof value === "object" && !Array.isArray(value) ? (value as JsonObject) : {};
  return { frontmatter, body, frontmatterText };
}

/**
 * Build a markdown file from frontmatter and a body. When `previous` is given, its frontmatter is
 * updated in place: keys set to `undefined` are removed, others are set, comments are kept.
 */
export function serializeMarkdown(frontmatter: JsonObject, body: string, previous?: string): string {
  const prior = previous === undefined ? undefined : parseMarkdown(previous);
  const parsed = prior?.frontmatterText && !prior.error ? parseDocument(prior.frontmatterText) : undefined;
  const doc: Document = parsed && isMap(parsed.contents) ? parsed : new Document({});
  for (const [key, value] of Object.entries(frontmatter)) {
    if (value === undefined) doc.delete(key);
    else doc.set(key, value);
  }
  const keys = isMap(doc.contents) ? doc.contents.items.length : 0;
  const content = body.trim() === "" ? "" : `${body.trim()}\n`;
  if (keys === 0) return content;
  const yamlText = doc.toString({ lineWidth: 0 }).trimEnd();
  return `---\n${yamlText}\n---\n${content ? `\n${content}` : ""}`;
}

export interface MarkdownEntity {
  /** ID from the path: `team/reviewer` for `team/reviewer.md`. */
  id: string;
  file: string;
  /** Folder the entity was found in. */
  root: string;
  frontmatter: JsonObject;
  body: string;
  error?: string;
}

async function walk(dir: string, depth: number, out: string[]) {
  if (depth < 0) return;
  let entries: import("node:fs").Dirent[];
  try {
    entries = await fs.readdir(dir, { withFileTypes: true });
  } catch {
    return;
  }
  for (const entry of entries) {
    if (entry.name.startsWith(".") || entry.name === "node_modules") continue;
    const full = path.join(dir, entry.name);
    // Skills are often symlinked in from elsewhere; follow links (the depth limit stops cycles).
    const stat = entry.isSymbolicLink() ? await fs.stat(full).catch(() => undefined) : entry;
    if (!stat) continue;
    if (stat.isDirectory()) await walk(full, depth - 1, out);
    else if (stat.isFile() && entry.name.toLowerCase().endsWith(".md")) out.push(full);
  }
}

/** Every `*.md` under the folders, read and parsed. Earlier folders win when IDs clash. */
export async function listMarkdownEntities(roots: string[], maxDepth = 6): Promise<MarkdownEntity[]> {
  const seen = new Set<string>();
  const out: MarkdownEntity[] = [];
  for (const root of roots) {
    const files: string[] = [];
    await walk(root, maxDepth, files);
    files.sort();
    for (const file of files) {
      const id = path.relative(root, file).replace(/\.md$/i, "").split(path.sep).join("/");
      if (seen.has(id)) continue;
      seen.add(id);
      const text = await fs.readFile(file, "utf8").catch(() => "");
      const parsed = parseMarkdown(text);
      out.push({ id, file, root, frontmatter: parsed.frontmatter, body: parsed.body, error: parsed.error });
    }
  }
  return out;
}

/** A file name for a new entity: `Code Reviewer` → `code-reviewer`. Slashes make sub-folders. */
export function entityFileName(id: string): string {
  return (
    id
      .split(/[/\\]/)
      .map((part) =>
        part
          .trim()
          .toLowerCase()
          .replace(/[^a-z0-9._-]+/g, "-")
          .replace(/^[-.]+|-+$/g, ""),
      )
      // `.` and `..` would leave the folder; leading dots are stripped above, so they end up empty.
      .filter((part) => part !== "" && part !== "." && part !== "..")
      .join("/") || "untitled"
  );
}

/** Why an ID can't name a markdown file, or undefined when it can. */
export function entityIdError(id: string): string | undefined {
  if (id.split(/[/\\]/).some((part) => part.trim() === "." || part.trim() === "..")) {
    return "Don't use . or .. as a folder name";
  }
  return undefined;
}

/** The `.md` file for an entity ID inside `dir`. Throws if the result would be outside `dir`. */
export function entityFilePath(dir: string, id: string): string {
  const file = path.resolve(dir, `${entityFileName(id)}.md`);
  const relative = path.relative(path.resolve(dir), file);
  if (relative.startsWith("..") || path.isAbsolute(relative)) {
    throw new Error(`"${id}" would be saved outside ${dir}`);
  }
  return file;
}
