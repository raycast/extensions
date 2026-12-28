import { createHash } from "node:crypto";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import type { BrowserEntry } from "../types";
import type { BrowserIconAdapter } from "./browser-icon-adapter";
import { queryReadonly } from "./sqlite";

export class ChromePageIconAdapter implements BrowserIconAdapter {
  private version?: number;
  // 已命中的图标在同一次命令生命周期内跨 version 复用，避免渐进加载反复查 SQLite；
  // 缺失记录仍随 version 刷新清空，允许数据更新后重试。
  private resolved = new Map<string, string>();
  private missing = new Set<string>();
  private directory?: string;
  private files = new Set<string>();
  private queue: Promise<unknown> = Promise.resolve();

  getIcons(
    entries: readonly BrowserEntry[],
    version: number,
    signal?: AbortSignal,
  ) {
    const pending = this.queue.then(() => this.read(entries, version, signal));
    this.queue = pending.catch(() => {});
    return pending;
  }

  dispose() {
    const pending = this.queue.then(async () => {
      if (this.directory)
        await rm(this.directory, { recursive: true, force: true });
      this.directory = undefined;
      this.files.clear();
      this.resolved.clear();
      this.missing.clear();
      this.version = undefined;
    });
    this.queue = pending.catch(() => {});
    return pending;
  }

  private async read(
    entries: readonly BrowserEntry[],
    version: number,
    signal?: AbortSignal,
  ) {
    const icons = new Map<string, string>();
    if (signal?.aborted) return icons;
    if (this.version !== version) {
      this.missing.clear();
      this.version = version;
    }
    const candidates = entries.filter(
      (entry) =>
        (entry.source !== "tab" || Boolean(entry.tabId)) &&
        !entry.incognito &&
        entry.profile &&
        (entry.browserId ?? "chrome") ===
          (entry.profile.browserId ?? "chrome") &&
        /^https?:\/\//i.test(entry.url),
    );
    const key = (profile: string, url: string) =>
      JSON.stringify([profile, url]);
    const profiles = new Map<string, Set<string>>();
    for (const entry of candidates) {
      const profile = entry.profile!.path;
      const cacheKey = key(profile, entry.url);
      if (this.resolved.has(cacheKey) || this.missing.has(cacheKey)) continue;
      const urls = profiles.get(profile) ?? new Set<string>();
      urls.add(entry.url);
      profiles.set(profile, urls);
    }
    for (const [profile, urls] of profiles) {
      const pending = [...urls];
      for (let offset = 0; offset < pending.length; offset += 80) {
        if (signal?.aborted) return icons;
        const batch = pending.slice(offset, offset + 80);
        try {
          // 精确匹配所属配置的页面 URL，优先取接近 32px 的 PNG。
          const values = batch
            .map((url) => `'${url.replaceAll("'", "''")}'`)
            .join(",");
          const rows: { page_url: string; image: string }[] = JSON.parse(
            (await queryReadonly(
              path.join(profile, "Favicons"),
              `
            SELECT page_url, image FROM (
              SELECT m.page_url, hex(b.image_data) AS image,
                ROW_NUMBER() OVER (PARTITION BY m.page_url ORDER BY abs(b.width - 32), b.width DESC, b.id DESC) AS rank
              FROM icon_mapping m JOIN favicon_bitmaps b ON b.icon_id = m.icon_id
              WHERE m.page_url IN (${values}) AND length(b.image_data) > 0
            ) WHERE rank = 1
          `,
            )) || "[]",
          );
          if (signal?.aborted) return icons;
          for (const row of rows) {
            if (signal?.aborted) return icons;
            const data = Buffer.from(row.image, "hex");
            if (data.subarray(0, 8).toString("hex") !== "89504e470d0a1a0a")
              continue;
            this.directory ??= await mkdtemp(
              path.join(tmpdir(), "blazwitcher-page-icons-"),
            );
            const filename = path.join(
              this.directory,
              `${createHash("sha256").update(data).digest("hex")}.png`,
            );
            if (!this.files.has(filename)) {
              await writeFile(filename, data, { mode: 0o600 });
              this.files.add(filename);
            }
            const cacheKey = key(profile, row.page_url);
            this.missing.delete(cacheKey);
            this.resolved.set(cacheKey, filename);
          }
          // 整批完成后才缓存缺失；取消不能把未处理页面记为不存在。
          for (const url of batch) {
            const cacheKey = key(profile, url);
            if (!this.resolved.has(cacheKey)) this.missing.add(cacheKey);
          }
        } catch {
          // 缓存缺失、被锁住或损坏时沿用来源图标；刷新数据后再尝试。
          for (const url of batch) this.missing.add(key(profile, url));
        }
      }
    }
    for (const entry of candidates) {
      const icon = this.resolved.get(key(entry.profile!.path, entry.url));
      if (icon) icons.set(entry.id, icon);
    }
    return icons;
  }
}
