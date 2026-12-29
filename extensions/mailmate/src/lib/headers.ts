import { promises as fs } from "node:fs";
import { addressParser, decodeWords } from "postal-mime";

export type Headers = {
  messageId?: string;
  /** Milliseconds since the Unix epoch; undefined when the Date header is missing or does not parse. */
  date?: number;
  fromName: string;
  fromAddress: string;
  /** Recipients as `Name <address>`, comma-separated. */
  to: string;
  cc: string;
  subject: string;
  /**
   * `parseHeaders`: the headers allow attachments (a top `multipart/mixed` part, or `X-MS-Has-Attach: yes`).
   * `readHeaders`: also a part says `Content-Disposition: attachment`, so that inline images do not count.
   */
  attachment: boolean;
};

/** The bytes before the first empty line. Reads 8 KB, and 64 KB when the headers are longer. */
export async function readHeaderBytes(file: string): Promise<Buffer> {
  const handle = await fs.open(file, "r");
  try {
    for (const size of [8192, 65536]) {
      const buffer = Buffer.alloc(size);
      const { bytesRead } = await handle.read(buffer, 0, size, 0);
      const bytes = buffer.subarray(0, bytesRead);
      // The header section ends with its last line break: "\r\n" before "\r\n", or "\n" before "\n".
      const crlf = bytes.indexOf("\r\n\r\n");
      const lf = bytes.indexOf("\n\n");
      const ends = [crlf >= 0 ? crlf + 2 : -1, lf >= 0 ? lf + 1 : -1].filter((i) => i >= 0);
      if (ends.length > 0) return bytes.subarray(0, Math.min(...ends));
      // A file shorter than the read, or headers longer than 64 KB: keep what was read.
      if (bytesRead < size || size === 65536) return bytes;
    }
    return Buffer.alloc(0);
  } finally {
    await handle.close();
  }
}

const DISPOSITION = ["Content-Disposition:", "content-disposition:", "CONTENT-DISPOSITION:"].map((k) => Buffer.from(k));

/** True when `bytes` has a `Content-Disposition: attachment` header line. Searches bytes, so that no string is made. */
function attachedIn(bytes: Buffer): boolean {
  for (const key of DISPOSITION) {
    for (let i = bytes.indexOf(key); i >= 0; i = bytes.indexOf(key, i + 1)) {
      const lineStart = i === 0 || bytes[i - 1] === 0x0a;
      const value = bytes
        .toString("latin1", i + key.length, i + key.length + 16)
        .trimStart()
        .toLowerCase();
      if (lineStart && value.startsWith("attachment")) return true;
    }
  }
  return false;
}

/** True when a part of the file says `Content-Disposition: attachment`. Reads 64 KB at a time and stops there. */
export async function hasAttachmentPart(file: string): Promise<boolean> {
  const handle = await fs.open(file, "r");
  try {
    // The last 64 bytes of a read are read again, so that a line cut between two reads is found.
    const buffer = Buffer.allocUnsafe(65536);
    for (let position = 0; ; position += buffer.length - 64) {
      const { bytesRead } = await handle.read(buffer, 0, buffer.length, position);
      if (attachedIn(buffer.subarray(0, bytesRead))) return true;
      if (bytesRead < buffer.length) return false;
    }
  } finally {
    await handle.close();
  }
}

/** The headers of a message file, with `attachment` checked in the body when the headers allow attachments. */
export async function readHeaders(file: string): Promise<Headers> {
  const headers = parseHeaders(await readHeaderBytes(file));
  return headers.attachment ? { ...headers, attachment: await hasAttachmentPart(file) } : headers;
}

const mailbox = (m: { name: string; address?: string }) => (m.name ? `${m.name} <${m.address}>` : (m.address ?? ""));

/** Parses the headers the index keeps. RFC 2047 words in names and the subject are decoded. */
export function parseHeaders(bytes: Buffer): Headers {
  const fields = new Map<string, string>();
  for (const line of bytes
    .toString("utf8")
    .replace(/\r?\n[ \t]+/g, " ")
    .split(/\r?\n/)) {
    const colon = line.indexOf(":");
    const key = line.slice(0, colon).trim().toLowerCase();
    if (colon > 0 && !fields.has(key)) fields.set(key, line.slice(colon + 1).trim());
  }
  const list = (key: string) => addressParser(fields.get(key) ?? "", { flatten: true });
  const from = list("from")[0];
  const time = Date.parse(fields.get("date") ?? "");
  return {
    messageId: fields.get("message-id") || undefined,
    date: Number.isNaN(time) ? undefined : time,
    fromName: from?.name ?? "",
    fromAddress: from?.address ?? "",
    to: list("to").map(mailbox).join(", "),
    cc: list("cc").map(mailbox).join(", "),
    subject: decodeWords(fields.get("subject") ?? "").trim(),
    attachment:
      /^\s*multipart\/mixed\b/i.test(fields.get("content-type") ?? "") ||
      /^\s*yes\b/i.test(fields.get("x-ms-has-attach") ?? ""),
  };
}
