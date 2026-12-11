import { LocalStorage } from "@raycast/api";
import type { TunnelConfig } from "./types";
import {
  mergeMigrationSaveback,
  mergeTunnels,
  parseTunnelsRaw,
} from "./lib/tunnels";

export const STORAGE_KEY = "pforward.tunnels.v1";

/**
 * Load danh sách tunnel từ LocalStorage.
 * MIGRATION tự động (parse core: src/lib/tunnels.ts — single owner):
 * - direction + localPort/remotePort → ports: [{local, remote, direction}]
 * - direction + ports:[{local,remote}] → copy direction vào từng mapping
 * - item where ALL mappings are invalid → corrupt PLACEHOLDER (⚠ name,
 *   corrupt=reason) — surfaced in the UI, never silently dropped (#12), and
 *   its live ssh stays protected from orphan-kill via startManager loop-2.
 * Sau đó xoá các field legacy và SAVE LẠI. SSH args không đổi nên startManager vẫn adopt
 * process đang chạy qua pidfile, không double-spawn.
 *
 * F-RR4/#3: phân biệt corrupt vs empty — trả [] CHỈ khi raw null/undefined (chưa có dữ liệu);
 * trả null khi read/parse LỖI (storage corrupt). Callers guard null → KHÔNG save [] đè config
 * và KHÔNG để null chảy tới startManager như một list rỗng.
 */
/** One raw getItem + parse — no save-back side effect. `null` on corrupt. */
async function readParsedOnce(): Promise<{
  tunnels: TunnelConfig[];
  migrated: boolean;
} | null> {
  const raw = await LocalStorage.getItem<string>(STORAGE_KEY);
  if (raw === undefined || raw === null)
    return { tunnels: [], migrated: false };
  return parseTunnelsRaw(raw); // null → caller sees corrupt
}

export async function loadTunnels(): Promise<TunnelConfig[] | null> {
  try {
    const parsed = await readParsedOnce();
    if (parsed === null) return null;
    if (!parsed.migrated) return parsed.tunnels;
    // Migration save-back: merge onto a FRESH re-read by id — a blind overwrite
    // would clobber a concurrent add / resurrect a concurrent delete landing in
    // the getItem→setItem gap. Migrated values apply to items still present in
    // fresh; fresh-only items are kept; migrated-only items are dropped.
    const fresh = await readParsedOnce();
    if (fresh === null) return parsed.tunnels; // fresh read failed — skip save-back, serve parsed
    const merged = mergeMigrationSaveback(parsed.tunnels, fresh.tunnels);
    await saveTunnels(merged);
    return merged; // what is actually persisted now
  } catch {
    return null; // corrupt/read error — không trả [] mù (tránh caller save [] đè config)
  }
}

export async function saveTunnels(tunnels: TunnelConfig[]): Promise<void> {
  await LocalStorage.setItem(STORAGE_KEY, JSON.stringify(tunnels));
}

/**
 * Merge-on-write update for the tunnel array (finding #4 fix — shared path).
 *
 * LocalStorage exposes only whole-value getItem/setItem — there is NO lock or
 * CAS primitive. So the honest bound is merge semantics: this helper loads a
 * base, runs `mutator`, re-loads FRESH right before writing, and merges by id
 * + field-diff (src/lib/tunnels.ts mergeTunnels) so a concurrent writer's
 * changes to OTHER tunnels — and to fields this mutation didn't touch — are
 * preserved instead of being clobbered by a stale full-array overwrite.
 *
 * RESIDUAL RACE (documented, no stronger primitive exists): a concurrent
 * write to the SAME field of the SAME tunnel landing between our fresh-read
 * and setItem still loses — last writer wins. A concurrent DELETE of an id
 * our mutator kept is honored (mergeTunnels drops it), and a concurrent ADD
 * survives. The window is shrunk to getItem→setItem only.
 *
 * RUNTIME-SIDE NOTE (ui-decisions callers): the mutator decides on the
 * PRE-MERGE base read and this boolean cannot report a merge-time drop — a
 * concurrent delete/disable in the gap lands in storage AFTER the decision
 * ran, so the caller's post-save stop/spawn + success HUD may act on a
 * tunnel storage just dropped (bounded ≤30s ghost — accepted no-CAS bound).
 *
 * Returns false when storage is corrupt on either read — in that case the
 * mutator did NOT run (no base to mutate) and nothing is saved: never
 * overwrite corrupt storage.
 */
export async function updateTunnels(
  mutator: (all: TunnelConfig[]) => TunnelConfig[],
): Promise<boolean> {
  const base = await loadTunnels();
  if (base === null) return false;
  const mutated = mutator(base);
  const fresh = await loadTunnels();
  if (fresh === null) return false;
  await saveTunnels(mergeTunnels(base, mutated, fresh));
  return true;
}
