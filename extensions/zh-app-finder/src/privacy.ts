import { createHash, randomUUID } from "node:crypto";
import { existsSync, readFileSync, writeFileSync, renameSync } from "node:fs";
import { join } from "node:path";
import { App, stem } from "./scan";

export const hash = (value: string) =>
  createHash("sha256").update(value).digest("hex");
const key = (app: App) => hash(stem(app.path).normalize("NFKC").toLowerCase());
const prefs = (dir: string) => join(dir, "private-apps.json");

export function privacyList(dir: string): Set<string> {
  if (!existsSync(prefs(dir))) return new Set();
  const raw = JSON.parse(readFileSync(prefs(dir), "utf8"));
  if (
    !Array.isArray(raw) ||
    !raw.every((s) => typeof s === "string" && /^[a-f0-9]{64}$/.test(s))
  )
    throw new Error("隐私设置无法读取，已暂停识别");
  return new Set(raw);
}
export function isPrivate(dir: string, app: App) {
  try {
    return privacyList(dir).has(key(app));
  } catch {
    return true;
  }
}
export function setPrivate(dir: string, app: App, blocked: boolean) {
  const ids = privacyList(dir);
  if (blocked) ids.add(key(app));
  else ids.delete(key(app));
  const tmp = prefs(dir) + "." + randomUUID();
  writeFileSync(tmp, JSON.stringify([...ids]), { mode: 0o600, flag: "wx" });
  renameSync(tmp, prefs(dir));
}
// The only app field allowed across the model boundary. Avoid paths, emails,
// command-like filenames, identifiers that look secret, and ambiguous data.
export function publicName(app: App) {
  const name = stem(app.path).normalize("NFKC").trim();
  if (
    !/^[\p{L}\p{N}][\p{L}\p{N} .+#()_-]{0,79}$/u.test(name) ||
    /\d{7}|(?:^|[ _-])(?:sk-|ghp_|password|private|secret|token|vault|keychain)|密码|私密|钱包|钥匙串|保密|内部|[A-Za-z0-9]{30}/i.test(
      name,
    )
  )
    return;
  return name;
}
export function canShare(dir: string, app: App) {
  return !!publicName(app) && !isPrivate(dir, app);
}
