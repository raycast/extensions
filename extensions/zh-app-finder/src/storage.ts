import {
  existsSync,
  mkdirSync,
  readFileSync,
  writeFileSync,
  renameSync,
  unlinkSync,
  statSync,
  utimesSync,
} from "node:fs";
import { join } from "node:path";
import { canShare, publicName } from "./privacy";
import { randomUUID } from "node:crypto";
import { defaultInfo, Info } from "./catalog";
import { App, visible } from "./scan";
import { Engine, parseReply, promptFor, validate } from "./model";
import type { Row } from "./search";
export type Cached = Row & { retry?: number };
type Snapshot = { rows: Cached[]; lastError?: string };
const pathFor = (dir: string) => join(dir, "apps-v1.json");
// Keep a specific local classification if the model could only return "other".
function resolvedInfo(app: App, info?: Info): Info {
  if (!info) return defaultInfo(app);
  return info.cat === "other" ? { ...info, cat: defaultInfo(app).cat } : info;
}
export function load(dir: string): Snapshot {
  try {
    const data = JSON.parse(readFileSync(pathFor(dir), "utf8"));
    if (!Array.isArray(data.rows)) throw Error();
    return {
      rows: data.rows
        .filter(
          (r: Cached) =>
            typeof r?.path === "string" &&
            visible(r.path) &&
            typeof r.name === "string" &&
            typeof r.source === "string" &&
            (!r.localizedName || typeof r.localizedName === "string") &&
            (!r.bundleId || typeof r.bundleId === "string") &&
            (!r.systemCategory || typeof r.systemCategory === "string") &&
            (!r.source || validate(r.info)),
        )
        .map((r: Cached) => ({
          ...r,
          info: resolvedInfo(r, r.source ? validate(r.info) : undefined),
        })),
      lastError: data.lastError,
    };
  } catch {
    return { rows: [] };
  }
}
export function merge(old: Cached[], apps: App[]): Cached[] {
  const byPath = new Map(old.map((row) => [row.path, row]));
  const byBundle = new Map(
    old.filter((r) => r.bundleId).map((row) => [row.bundleId, row]),
  );
  return apps.map((app) => {
    const previous = byPath.get(app.path);
    const same =
      previous &&
      (!previous.bundleId ||
        !app.bundleId ||
        previous.bundleId === app.bundleId);
    const cached = same
      ? previous
      : app.bundleId
        ? byBundle.get(app.bundleId)
        : undefined;
    const enriched = {
      ...app,
      localizedName: /\p{Script=Han}/u.test(app.localizedName || "")
        ? app.localizedName
        : /\p{Script=Han}/u.test(cached?.localizedName || "")
          ? cached?.localizedName
          : app.localizedName || cached?.localizedName,
      systemCategory: app.systemCategory || cached?.systemCategory,
    };
    return {
      ...enriched,
      bundleId: app.bundleId || (same ? previous.bundleId : undefined),
      source: cached?.source || "",
      info: cached?.source ? cached.info : defaultInfo(enriched),
      retry: cached?.retry,
      discoveredAt: cached
        ? cached.discoveredAt
        : old.length
          ? Date.now()
          : undefined,
    };
  });
}

type Options = {
  dir: string;
  discover: () => Promise<App[]>;
  engine?: Engine;
  // Only files and names shown to the user in the confirmation dialog.
  approved?: ReadonlyMap<string, string>;
  retry?: boolean;
  target?: string;
  update?: (rows: Cached[], pending: number) => void;
};
export async function synchronize({
  dir,
  discover,
  engine,
  approved,
  retry,
  target,
  update,
}: Options) {
  mkdirSync(dir, { recursive: true, mode: 0o700 });
  const lock = join(dir, "sync.lock"),
    token = randomUUID();
  // A foreground search and an hourly refresh may run in separate processes.
  try {
    if (Date.now() - statSync(lock).mtimeMs > 120000) unlinkSync(lock);
  } catch {
    /* No existing lock. */
  }
  try {
    writeFileSync(lock, token, { flag: "wx", mode: 0o600 });
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "EEXIST")
      return { ...load(dir), busy: true, generated: 0 };
    throw error;
  }
  const owns = () => {
    try {
      return readFileSync(lock, "utf8") === token;
    } catch {
      return false;
    }
  };
  try {
    const old = load(dir);
    const apps = await discover();
    if (!apps.length && old.rows.length)
      throw Error("未能读取应用，保留上次索引");
    const rows = merge(old.rows, apps);
    let generated = 0;
    const pending =
      engine && approved
        ? rows
            .filter(
              (r) => canShare(dir, r) && approved.get(r.path) === publicName(r),
            )
            .filter((r) =>
              target
                ? r.path === target
                : !r.source &&
                  r.info.cat === "other" &&
                  (retry || !r.retry || r.retry <= Date.now()),
            )
        : [];
    // Give previously unseen and unknown applications priority.
    pending.sort(
      (a, b) =>
        Number(!!a.retry) - Number(!!b.retry) ||
        Number(b.info.cat === "other") - Number(a.info.cat === "other"),
    );
    let lastError: string | undefined =
      !target &&
      engine &&
      rows.some((r) => !r.source && r.retry && r.retry > Date.now())
        ? old.lastError
        : undefined;
    function commit() {
      if (!owns()) throw Error("索引已由另一个任务更新");
      const tmp = pathFor(dir) + ".tmp";
      if (existsSync(tmp)) unlinkSync(tmp);
      writeFileSync(tmp, JSON.stringify({ rows, lastError }), {
        mode: 0o600,
        flag: "wx",
      });
      renameSync(tmp, pathFor(dir));
      const now = new Date();
      utimesSync(lock, now, now);
      update?.([...rows], pending.length);
    }
    if (engine && target && !pending.length)
      lastError = "应用已变动或受隐私保护，未发送";
    commit();
    while (engine && pending.length) {
      const batch = pending
        .splice(0, engine.name === "Ollama" ? 4 : 10)
        .filter((r) => canShare(dir, r));
      if (!batch.length) continue;
      let stop = false;
      try {
        const reply = await engine.ask(
          promptFor(batch),
          AbortSignal.timeout(60000),
        );
        const valid = parseReply(reply, batch.length);
        batch.forEach((row, id) => {
          const info = valid.get(id);
          if (info) {
            row.info = resolvedInfo(row, info);
            row.source = engine.name;
            delete row.retry;
            generated++;
          } else if (!row.source) row.retry = Date.now() + 24 * 3600000;
        });
        if (valid.size !== batch.length)
          lastError = "部分应用无法识别，已保留原有资料";
        if (!valid.size && batch.length > 1 && !reply.includes("[]"))
          stop = true;
      } catch (error) {
        const message = error instanceof Error ? error.message : "";
        lastError = /^接口返回 HTTP \d+$/.test(message)
          ? message
          : engine.name + " 暂时不可用，请检查模型与连接";
        stop = true;
      }
      if (stop) {
        for (const r of [...batch, ...pending])
          if (!r.source) r.retry = Date.now() + 30 * 60000;
        pending.length = 0;
      }
      if (!rows.some((r) => !r.source && r.retry) && (!target || generated > 0))
        lastError = undefined;
      commit();
    }
    return { rows, busy: false, generated, lastError };
  } finally {
    if (owns()) unlinkSync(lock);
  }
}

export function isUpdating(dir: string) {
  try {
    return Date.now() - statSync(join(dir, "sync.lock")).mtimeMs <= 120000;
  } catch {
    return false;
  }
}

export function clearIndex(dir: string) {
  mkdirSync(dir, { recursive: true, mode: 0o700 });
  const lock = join(dir, "sync.lock");
  writeFileSync(lock, randomUUID(), { flag: "wx", mode: 0o600 });
  try {
    for (const f of [pathFor(dir), pathFor(dir) + ".tmp"])
      if (existsSync(f)) unlinkSync(f);
  } finally {
    unlinkSync(lock);
  }
}
