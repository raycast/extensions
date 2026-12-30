import { mkdir, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import type { Nodes } from "mdast";
import { markdownMessage } from "./codex-annotations";
import { type ChatMessage, visualizationPage } from "./codex-html";
import { chatMedia } from "./codex-media";

export const conversationFile = "Conversation.md";
const chartMarker = /\uE200visualize\uE202(\{[^\uE201\n]*\})\uE201/gu;
const missingImage = "_This image is unavailable offline._";

function* walk(node: Nodes): Generator<Nodes> {
  yield node;
  if ("children" in node) {
    for (const child of node.children) yield* walk(child);
  }
}

async function markdownNodes(text: string) {
  const { fromMarkdown } = await import("mdast-util-from-markdown");
  // The mask keeps Markdown in chart titles from shifting the original offsets.
  return [...walk(fromMarkdown(text.replace(chartMarker, (match) => "x".repeat(match.length))))];
}

// Markdown resolves a label against the first definition in the entire file, even across message boundaries.
async function scopeReferences(text: string, used: Set<string>) {
  if (!text.includes("]:")) return text;
  const nodes = await markdownNodes(text);
  const names = new Map<string, string>();
  let serial = used.size;
  for (const node of nodes) {
    if (node.type !== "definition" || names.has(node.identifier)) continue;
    let name = `clipmark-${++serial}`;
    while (used.has(name)) name = `clipmark-${++serial}`;
    used.add(name);
    names.set(node.identifier, name);
  }

  // Only the label changes. An image inside a link has its own label, which ends before the outer one.
  const edits: { start: number; end: number; value: string }[] = [];
  for (const node of nodes) {
    if (node.type !== "definition" && node.type !== "linkReference" && node.type !== "imageReference") continue;
    const name = names.get(node.identifier);
    const start = node.position?.start.offset;
    const end = node.position?.end.offset;
    if (!name || start === undefined || end === undefined) continue;
    const raw = text.slice(start, end);
    const original =
      node.type === "definition"
        ? /^\[(?:\\.|[^\]\\])*\]/s.exec(raw)?.[0]
        : node.referenceType === "shortcut"
          ? ""
          : /\[(?:\\.|[^[\]\\])*\]$/s.exec(raw)?.[0];
    if (original === undefined) continue;
    const from = node.type === "definition" ? start : end - original.length;
    edits.push({ start: from, end: from + original.length, value: `[${name}]` });
  }
  let result = "";
  let cursor = 0;
  for (const edit of edits.sort((a, b) => a.start - b.start)) {
    result += text.slice(cursor, edit.start) + edit.value;
    cursor = edit.end;
  }
  return result + text.slice(cursor);
}

export async function markdownDocument(title: string, messages: ChatMessage[], render = plainMarkdown) {
  const sections = [`# ${title}`];
  for (const message of messages) sections.push(await render(message));
  if (messages.length > 1 || title.includes("[")) {
    // Reserve literal labels before assigning names so even a later [clipmark-1] stays plain text.
    const used = new Set<string>();
    for (const section of sections) {
      for (const [label] of section.matchAll(/clipmark-\d+/gi)) used.add(label.toLowerCase());
    }
    for (let i = 1; i < sections.length; i++) sections[i] = await scopeReferences(sections[i], used);
  }
  return sections.join("\n\n") + "\n";
}

async function plainMarkdown(message: ChatMessage) {
  const text = markdownMessage(message);
  if (message.speaker !== "Assistant" || !text.includes("\uE200visualize")) return text;
  // A text-only export should not expose the chart's local path or change literal code examples.
  let result = "";
  let cursor = 0;
  for (const node of await markdownNodes(text)) {
    if (node.type !== "text") continue;
    const start = node.position?.start.offset;
    const end = node.position?.end.offset;
    if (start === undefined || end === undefined) continue;
    result +=
      text.slice(cursor, start) +
      text.slice(start, end).replace(chartMarker, (marker, json) => {
        try {
          const { path } = JSON.parse(json);
          if (typeof path === "string" && !/^(?:file:|~?\/)/i.test(path)) return marker;
        } catch {
          // A malformed reference can still contain a private path.
        }
        return "_This copy omits the visualization._";
      });
    cursor = end;
  }
  return result + text.slice(cursor);
}

function label(text: string) {
  return text.replace(/\s+/g, " ").replace(/[\\[\]<>]/g, "\\$&");
}

function assetWriter(folder: string, media: ReturnType<typeof chatMedia>) {
  let figures = 0;
  let charts = 0;
  const images = new Map<string, string>();

  async function save(kind: string, index: number, extension: string, data: Buffer | string) {
    const path = `assets/${kind}-${String(index).padStart(2, "0")}.${extension}`;
    await writeFile(join(folder, path), data, { flag: "wx", mode: 0o600 });
    return path;
  }

  async function imagePath(source: string, attachment = false) {
    const key = attachment && !source.startsWith("data:") ? "attachment:" + source : "image:" + source;
    let path = images.get(key);
    if (!path) {
      const file = await media.image(source, attachment);
      if (!file) return;
      path = await save("figure", ++figures, file.type, file.data);
      images.set(key, path);
    }
    return path;
  }

  async function image(source: string, alt: string, attachment = false) {
    const path = await imagePath(source, attachment);
    return path ? `![${label(alt)}](${path})` : missingImage;
  }

  async function visualization(json: string) {
    const chart = await media.visualization(json);
    if (!chart) return "_The original visualization is unavailable._";
    const path = await save("visualization", ++charts, "html", visualizationPage(chart));
    return `[${label(chart.title)}](${path})`;
  }

  async function rewrite(text: string, assistant: boolean) {
    if (!/!\[|<img\b|\uE200visualize|data:image\//i.test(text)) return text;
    const nodes = await markdownNodes(text);
    const references = new Set(nodes.flatMap((node) => (node.type === "imageReference" ? [node.identifier] : [])));
    const definitions = new Map<string, string | undefined>();
    for (const node of nodes) {
      if (node.type === "definition" && (references.has(node.identifier) || /^data:image\//i.test(node.url))) {
        if (!definitions.has(node.identifier)) definitions.set(node.identifier, await imagePath(node.url));
      }
    }

    // Only splice media nodes. Re-serializing the whole document can change code, math and whitespace.
    let result = "";
    let cursor = 0;
    function replace(start: number, end: number, value: string) {
      result += text.slice(cursor, start) + value;
      cursor = end;
    }

    for (const node of nodes) {
      const start = node.position?.start.offset;
      const end = node.position?.end.offset;
      if (start === undefined || end === undefined || start < cursor) continue;
      if (node.type === "image") {
        replace(start, end, await image(node.url, node.alt || ""));
      } else if (node.type === "imageReference" || node.type === "linkReference") {
        if (definitions.has(node.identifier) && !definitions.get(node.identifier)) replace(start, end, missingImage);
      } else if (node.type === "definition" && definitions.has(node.identifier)) {
        const path = definitions.get(node.identifier);
        replace(start, end, path ? `[${label(node.label || node.identifier)}]: ${path}` : "");
      } else if (node.type === "link" && /^data:image\//i.test(node.url)) {
        const path = await imagePath(node.url);
        replace(start, end, path ? text.slice(start, end).replace(node.url, path) : missingImage);
      } else if (node.type === "html") {
        for (const match of text.slice(start, end).matchAll(/<img\b[^>]*>/gi)) {
          const src = /\ssrc\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/i.exec(match[0]);
          const alt = /\salt\s*=\s*["']([^"']*)["']/i.exec(match[0]);
          const offset = start + match.index;
          const source = src?.[1] ?? src?.[2] ?? src?.[3];
          replace(offset, offset + match[0].length, source ? await image(source, alt?.[1] || "") : missingImage);
        }
      } else if (node.type === "text" && assistant) {
        for (const match of text.slice(start, end).matchAll(chartMarker)) {
          const offset = start + match.index;
          replace(offset, offset + match[0].length, await visualization(match[1]));
        }
      }
    }
    return result + text.slice(cursor);
  }

  return async (message: ChatMessage) => {
    const parts = [await rewrite(markdownMessage(message), message.speaker === "Assistant")];
    for (const source of message.images || []) parts.push(await image(source, "Attached image", true));
    return parts.join("\n\n");
  };
}

export async function writeMarkdownFolder(
  folder: string,
  id: string,
  title: string,
  messages: ChatMessage[],
  cwd?: string,
) {
  await mkdir(folder, { mode: 0o700 });
  try {
    await mkdir(join(folder, "assets"), { mode: 0o700 });
    const writeMessage = assetWriter(folder, chatMedia(id, cwd));
    const body = await markdownDocument(title, messages, writeMessage);
    await writeFile(join(folder, conversationFile), body, { flag: "wx", mode: 0o600 });
  } catch (error) {
    await rm(folder, { recursive: true, force: true }).catch(() => undefined);
    throw error;
  }
}
