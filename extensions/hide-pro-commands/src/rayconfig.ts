// Reads and writes Raycast 2 .rayconfig files:
//   "RAYCFG3\n" | uint32LE header length | gzip(header JSON) | payload | [16-byte GCM tag]
// The payload is gzip(JSON), AES-256-GCM encrypted when the header has `encryption`.
import { createDecipheriv, scrypt } from "node:crypto";
import { createReadStream } from "node:fs";
import { chmod, open, rename, rm, writeFile } from "node:fs/promises";
import { Writable } from "node:stream";
import { pipeline } from "node:stream/promises";
import { promisify } from "node:util";
import { createGunzip, gunzipSync, gzipSync } from "node:zlib";

const MAGIC = Buffer.from("RAYCFG3\n", "ascii");
const PREFIX = MAGIC.length + 4;
const TAG = 16;
const MAX_HEADER = 1024 * 1024;
const deriveKey = promisify<string, Buffer, number, Buffer>(scrypt);

export type Json = Record<string, unknown>;
export type CommandEntry = Json & { id: string; extensionId: string; enabled: boolean };
export type ExtensionEntry = Json & { id: string; enabled: boolean; meta?: Json };
export type Settings = Json & {
  schemaVersion: number;
  general: Json;
  commands: CommandEntry[];
  internalExtensions: ExtensionEntry[];
  nodeExtensions: (Json & { id: string })[];
};
export type Header = Json & {
  schemaVersion: number;
  exportedAt: string;
  appVersion?: string;
  encryption?: { iv: string; salt: string };
};

/** Collects the value of one top-level key and skips the rest, so chats and clipboard data are never kept. */
class TopLevelValue extends Writable {
  private depth = 0;
  private inString = false;
  private escaped = false;
  private expectKey = false;
  private key: number[] | null = null;
  private capturing = false;
  private chunks: Buffer[] = [];
  found = false;
  private readonly wanted: string;
  constructor(wanted: string) {
    super();
    this.wanted = JSON.stringify(wanted).slice(1, -1);
  }
  _write(chunk: Buffer, _encoding: BufferEncoding, done: (error?: Error | null) => void) {
    let start = 0;
    for (let i = 0; i < chunk.length; i++) {
      const c = chunk[i];
      if (this.inString) {
        if (this.escaped) this.escaped = false;
        else if (c === 0x5c) this.escaped = true;
        else if (c === 0x22) {
          this.inString = false;
          if (this.key) {
            this.expectKey = false;
            this.capturing = Buffer.from(this.key).toString("utf8") === this.wanted;
            this.key = null;
            start = i + 1;
          }
          continue;
        }
        this.key?.push(c);
      } else if (c === 0x22) {
        this.inString = true;
        if (this.depth === 1 && this.expectKey) this.key = [];
      } else if (c === 0x7b || c === 0x5b) {
        this.depth++;
        if (this.depth === 1) this.expectKey = true;
      } else if (c === 0x7d || c === 0x5d) {
        this.depth--;
        if (this.depth === 0) this.finish(chunk, start, i);
      } else if (c === 0x2c && this.depth === 1) {
        this.finish(chunk, start, i);
        this.expectKey = true;
      }
    }
    if (this.capturing) this.chunks.push(Buffer.from(chunk.subarray(start)));
    done();
  }
  private finish(chunk: Buffer, start: number, end: number) {
    if (!this.capturing) return;
    this.chunks.push(Buffer.from(chunk.subarray(start, end)));
    this.capturing = false;
    this.found = true;
  }
  value(): unknown {
    // The captured bytes start with the ":" after the key.
    return JSON.parse(Buffer.concat(this.chunks).toString("utf8").replace(/^\s*:/, ""));
  }
}

export async function readSettings(path: string, password: string): Promise<{ header: Header; settings: Settings }> {
  const file = await open(path, "r");
  let header: Header;
  let payloadStart: number;
  let payloadEnd: number;
  let tag: Buffer | undefined;
  try {
    const { size } = await file.stat();
    const prefix = Buffer.alloc(PREFIX);
    await file.read(prefix, 0, PREFIX, 0);
    if (!prefix.subarray(0, MAGIC.length).equals(MAGIC)) {
      throw new Error("This is not a Raycast 2 export. Create a new one with Export Settings & Data.");
    }
    const length = prefix.readUInt32LE(MAGIC.length);
    if (length === 0 || length > MAX_HEADER || PREFIX + length > size) throw new Error("The export file is damaged.");
    const raw = Buffer.alloc(length);
    await file.read(raw, 0, length, PREFIX);
    header = JSON.parse(gunzipSync(raw).toString("utf8"));
    payloadStart = PREFIX + length;
    payloadEnd = header.encryption ? size - TAG : size;
    if (payloadEnd <= payloadStart) throw new Error("The export file is damaged.");
    if (header.encryption) {
      tag = Buffer.alloc(TAG);
      await file.read(tag, 0, TAG, payloadEnd);
    }
  } finally {
    await file.close();
  }
  if (header.schemaVersion !== 3) throw new Error(`Unsupported export version ${header.schemaVersion}.`);

  const source = createReadStream(path, { start: payloadStart, end: payloadEnd - 1 });
  const sink = new TopLevelValue("settings");
  if (header.encryption && tag) {
    const { salt, iv } = header.encryption;
    const key = await deriveKey(password, Buffer.from(salt, "hex"), 32);
    const decipher = createDecipheriv("aes-256-gcm", key, Buffer.from(iv, "hex"), { authTagLength: TAG });
    decipher.setAuthTag(tag);
    try {
      await pipeline(source, decipher, createGunzip(), sink);
    } catch {
      throw new Error("Wrong passphrase, or the export file is damaged.");
    }
  } else {
    await pipeline(source, createGunzip(), sink);
  }
  if (!sink.found) throw new Error("The export has no Settings category.");
  const settings = sink.value() as Settings;
  if (settings.schemaVersion !== 1 || !settings.general || !Array.isArray(settings.commands)) {
    throw new Error("The settings in this export have an unknown format.");
  }
  return { header, settings };
}

/** The smallest settings payload Raycast accepts: general settings as they are, plus the changed switches. */
export function buildPatch(settings: Settings, changes: Record<string, boolean>): Settings {
  const commands: CommandEntry[] = [];
  const internalExtensions: ExtensionEntry[] = [];
  for (const [id, enabled] of Object.entries(changes)) {
    // Keep existing entries whole: Raycast would otherwise receive empty alias, hotkey or preference fields.
    if (id.startsWith("e:r:")) {
      const current = settings.internalExtensions.find((entry) => entry.id === id);
      const entry: ExtensionEntry = { ...current, id, enabled };
      // Raycast adds these words again on import, and keeps the saved ones when they are left out.
      if (entry.meta && "customVocabulary" in entry.meta) {
        // eslint-disable-next-line @typescript-eslint/no-unused-vars -- left out on purpose
        const { customVocabulary: _words, ...meta } = entry.meta;
        entry.meta = meta;
      }
      internalExtensions.push(entry);
    } else {
      const current = settings.commands.find((entry) => entry.id === id);
      // "c:r:<key>::-::<command>" is built in, "c:n:<extension>::-::<command>" is installed.
      const extensionId = `e${id.slice(1, id.indexOf("::"))}`;
      commands.push({ extensionId, ...current, id, enabled });
    }
  }
  return {
    schemaVersion: settings.schemaVersion,
    general: settings.general,
    commands,
    internalExtensions,
    nodeExtensions: [],
    frecency: [],
  };
}

export async function writePatch(path: string, source: Header, settings: Settings, exportedAt: string) {
  // eslint-disable-next-line @typescript-eslint/no-unused-vars -- left out on purpose
  const { encryption: _encryption, ...rest } = source;
  const header = gzipSync(JSON.stringify({ ...rest, exportedAt }));
  const prefix = Buffer.alloc(PREFIX);
  MAGIC.copy(prefix);
  prefix.writeUInt32LE(header.length, MAGIC.length);
  // Written next to the target and then renamed, so a failed write leaves an existing file as it was.
  const temporary = `${path}.tmp`;
  try {
    const content = Buffer.concat([prefix, header, gzipSync(JSON.stringify({ settings }))]);
    await writeFile(temporary, content, { mode: 0o600 });
    await chmod(temporary, 0o600);
    await rename(temporary, path);
  } catch (error) {
    await rm(temporary, { force: true });
    throw error;
  }
}
