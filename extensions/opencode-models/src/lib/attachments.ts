import fs from "node:fs/promises";
import { fileURLToPath } from "node:url";
import type { AI } from "@raycast/api";
import type { SessionPromptInput } from "@opencode/client";
import { OpenCodeModelsError } from "./errors.ts";

export const MAX_ATTACHMENT_BYTES = 20 * 1024 * 1024;

export type PromptFileInput = NonNullable<SessionPromptInput["files"]>[number];

export interface AttachmentDeps {
  readFile?: (filePath: string) => Promise<Buffer>;
}

export interface ExtractedUserParts {
  text: string;
  files: PromptFileInput[];
}

function assertAttachmentSize(byteLength: number, mediaType?: string): void {
  if (byteLength > MAX_ATTACHMENT_BYTES) {
    const mb = (byteLength / (1024 * 1024)).toFixed(1);
    const kind = mediaType ? ` (${mediaType})` : "";
    throw new OpenCodeModelsError(
      "attachment_too_large",
      `Attachment${kind} is ${mb} MB, exceeding OpenCode's 20 MB per-attachment limit.`,
      { hint: "Use a smaller image or compress it below 20 MB." },
    );
  }
}

function estimateDataUriBytes(dataUri: string): number {
  const commaIdx = dataUri.indexOf(",");
  if (commaIdx === -1) return Buffer.byteLength(dataUri, "utf8");
  const header = dataUri.slice(0, commaIdx);
  const payload = dataUri.slice(commaIdx + 1);
  if (header.includes(";base64")) {
    return Buffer.from(payload, "base64").byteLength;
  }
  return Buffer.byteLength(decodeURIComponent(payload), "utf8");
}

async function toPromptFileInput(
  data: string | Uint8Array | ArrayBuffer | URL,
  mediaType: string,
  readFileFn: (filePath: string) => Promise<Buffer>,
): Promise<PromptFileInput> {
  if (data instanceof URL) {
    if (data.protocol === "file:") {
      const buf = await readFileFn(fileURLToPath(data));
      assertAttachmentSize(buf.byteLength, mediaType);
      return {
        uri: `data:${mediaType};base64,${buf.toString("base64")}`,
        source: { type: "inline" },
      };
    }
    if (data.protocol === "data:") {
      const uri = data.toString();
      assertAttachmentSize(estimateDataUriBytes(uri), mediaType);
      return { uri, source: { type: "inline" } };
    }
    const uri = data.toString();
    return {
      uri,
      source: { type: "uri", uri },
    };
  }

  if (typeof data === "string") {
    if (data.startsWith("data:")) {
      assertAttachmentSize(estimateDataUriBytes(data), mediaType);
      return {
        uri: data,
        source: { type: "inline" },
      };
    }
    if (data.startsWith("http://") || data.startsWith("https://")) {
      return {
        uri: data,
        source: { type: "uri", uri: data },
      };
    }
    const buf = Buffer.from(data, "base64");
    assertAttachmentSize(buf.byteLength, mediaType);
    return {
      uri: `data:${mediaType};base64,${buf.toString("base64")}`,
      source: { type: "inline" },
    };
  }

  const bytes =
    data instanceof ArrayBuffer ? Buffer.from(data) : Buffer.from(data.buffer, data.byteOffset, data.byteLength);
  assertAttachmentSize(bytes.byteLength, mediaType);
  return {
    uri: `data:${mediaType};base64,${bytes.toString("base64")}`,
    source: { type: "inline" },
  };
}

/**
 * Extracts text and OpenCode file attachments from Raycast user message content,
 * enforcing OpenCode's 20 MB per-attachment limit.
 */
export async function extractUserPromptParts(
  content: Extract<AI.ModelMessage, { role: "user" }>["content"],
  deps: AttachmentDeps = {},
): Promise<ExtractedUserParts> {
  const readFileFn = deps.readFile ?? ((filePath: string) => fs.readFile(filePath));
  const textParts: string[] = [];
  const files: PromptFileInput[] = [];

  for (const part of content) {
    if (part.type === "text") {
      if (part.text.length > 0) {
        textParts.push(part.text);
      }
      continue;
    }

    if (part.type === "file") {
      files.push(await toPromptFileInput(part.data, part.mediaType, readFileFn));
    }
  }

  return {
    text: textParts.join("\n"),
    files,
  };
}
