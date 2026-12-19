import { randomUUID } from "node:crypto";
import { createReadStream } from "node:fs";
import { stat } from "node:fs/promises";
import { basename, extname } from "node:path";
import type { ToolRequest } from "./tools";

interface Multipart {
  contentType: string;
  contentLength: number;
  chunks: () => AsyncGenerator<Buffer>;
}

const CRLF = "\r\n";

/** Stirling refuses some conversions unless the part is declared as application/pdf. */
const CONTENT_TYPES: Record<string, string> = {
  ".pdf": "application/pdf",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".gif": "image/gif",
  ".bmp": "image/bmp",
  ".tif": "image/tiff",
  ".tiff": "image/tiff",
  ".webp": "image/webp",
};

/** Encodes a tool request as multipart/form-data, streaming files from disk with a known length. */
export async function encodeMultipart(request: ToolRequest): Promise<Multipart> {
  const boundary = `stirling-raycast-${randomUUID()}`;
  const parts: Array<{ head: Buffer; file?: string; size: number }> = [];

  for (const [name, value] of Object.entries(request.fields)) {
    for (const item of Array.isArray(value) ? value : [value]) {
      const head = `--${boundary}${CRLF}Content-Disposition: form-data; name="${name}"${CRLF}${CRLF}${item}`;
      parts.push({ head: Buffer.from(head), size: 0 });
    }
  }
  const files: Array<[string, string]> = [
    ...request.files.map((file): [string, string] => ["fileInput", file]),
    ...Object.entries(request.attachments ?? {}),
  ];
  for (const [name, file] of files) {
    const { size } = await stat(file);
    const head =
      `--${boundary}${CRLF}Content-Disposition: form-data; name="${name}"; filename="${escapeFileName(file)}"${CRLF}` +
      `Content-Type: ${CONTENT_TYPES[extname(file).toLowerCase()] ?? "application/octet-stream"}${CRLF}${CRLF}`;
    parts.push({ head: Buffer.from(head), file, size });
  }

  const tail = Buffer.from(`--${boundary}--${CRLF}`);
  const contentLength = parts.reduce((total, part) => total + part.head.length + part.size + CRLF.length, tail.length);

  async function* chunks(): AsyncGenerator<Buffer> {
    for (const part of parts) {
      yield part.head;
      if (part.file && part.size > 0) {
        // Bounded to the announced size, in case the file grows during the upload.
        for await (const chunk of createReadStream(part.file, { end: part.size - 1 })) yield chunk as Buffer;
      }
      yield Buffer.from(CRLF);
    }
    yield tail;
  }

  return { contentType: `multipart/form-data; boundary=${boundary}`, contentLength, chunks };
}

function escapeFileName(path: string): string {
  return basename(path).normalize("NFC").replace(/"/g, "%22").replace(/\r/g, "%0D").replace(/\n/g, "%0A");
}
