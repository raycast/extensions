import { createCipheriv, createDecipheriv, createHash, randomBytes } from "node:crypto";
import type { Snapshot, View } from "./model";

const lifetime = 10 * 60 * 1000;

// A different credential, list or write revision cannot read an old preview.
function key(token: string, view: View, revision?: string) {
  return createHash("sha256")
    .update(JSON.stringify(["nirvana-preview-v1", token, view, revision]))
    .digest();
}

export function encodePreview(data: Snapshot, token: string, view: View, revision?: string) {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key(token, view, revision), iv);
  const tasks = data.tasks.map(({ note, ...task }) => ({
    ...task,
    note: note && { present: note.present, length: note.length },
  }));
  const payload = JSON.stringify({ saved: Date.now(), data: { ...data, tasks, preview: true } });
  const encrypted = Buffer.concat([cipher.update(payload, "utf8"), cipher.final()]);
  return Buffer.concat([iv, cipher.getAuthTag(), encrypted]).toString("base64");
}

export function decodePreview(
  raw: string,
  token: string,
  view: View,
  revision?: string,
  now = Date.now(),
): Snapshot | undefined {
  try {
    const bytes = Buffer.from(raw, "base64");
    const decipher = createDecipheriv("aes-256-gcm", key(token, view, revision), bytes.subarray(0, 12));
    decipher.setAuthTag(bytes.subarray(12, 28));
    const json = Buffer.concat([decipher.update(bytes.subarray(28)), decipher.final()]).toString("utf8");
    const { saved, data } = JSON.parse(json);
    if (now >= saved && now - saved < lifetime) return data;
  } catch {
    // Corrupt or from a different session. Fall through to the live request.
  }
}
