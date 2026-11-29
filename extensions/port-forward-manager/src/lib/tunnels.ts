import type { PortMapping, TunnelConfig, TunnelDirection } from "../types";

/**
 * Tunnel-config parse/migrate core + merge semantics — single tested owner
 * (F-RR4 / #12). Production callers live in src/store.ts (LocalStorage IO);
 * this module owns everything that is pure decision over `unknown` data.
 */

/**
 * Sentinel keyPath for corrupt placeholders. Contains a NUL byte so it can
 * NEVER substring-match a real ssh cmdline (argv can't contain NUL) — a
 * placeholder is therefore never spawnable and never matches any kill
 * predicate.
 */
export const CORRUPT_KEYPATH = "\u0000pforward/corrupt";

/**
 * Display marker corruptPlaceholder prefixes onto the name (`⚠ `) plus the
 * `(corrupt config)` suffix. `corrupt` itself is derived-only and self-heals
 * on parse, but the NAME is persisted verbatim — anything loaded into an
 * editable field (the setup form) must strip it via stripCorruptMarker or a
 * save would persist the marker into a now-valid tunnel's name.
 */
export const CORRUPT_NAME_PREFIX = "⚠ ";
export const CORRUPT_NAME_SUFFIX = " (corrupt config)";

/**
 * Strip the corrupt-placeholder display marker for a user-editable field
 * (setup form load — routed item). Idempotent: plain names pass through
 * verbatim; a name that is nothing but the marker reduces to empty — the
 * form's non-empty name validation keeps it honest.
 */
export function stripCorruptMarker(name: string): string {
  let n = name;
  if (n.startsWith(CORRUPT_NAME_PREFIX))
    n = n.slice(CORRUPT_NAME_PREFIX.length);
  if (n.endsWith(CORRUPT_NAME_SUFFIX))
    n = n.slice(0, -CORRUPT_NAME_SUFFIX.length);
  return n;
}

function isDirection(value: unknown): value is TunnelDirection {
  return value === "L" || value === "R";
}

function hasValidPorts(m: unknown): m is { local: number; remote: number } {
  if (typeof m !== "object" || m === null) return false;
  const o = m as Record<string, unknown>;
  return (
    typeof o.local === "number" &&
    Number.isInteger(o.local) &&
    o.local >= 1 &&
    o.local <= 65535 &&
    typeof o.remote === "number" &&
    Number.isInteger(o.remote) &&
    o.remote >= 1 &&
    o.remote <= 65535
  );
}

function baseFieldsValid(o: Record<string, unknown>): boolean {
  return (
    typeof o.id === "string" &&
    typeof o.name === "string" &&
    typeof o.host === "string" &&
    typeof o.keyPath === "string" &&
    typeof o.enabled === "boolean"
  );
}

/** Nhận dạng config mới hoặc một trong hai dạng legacy có direction ở cấp tunnel. */
function isValidTunnel(t: unknown): t is Record<string, unknown> {
  if (typeof t !== "object" || t === null) return false;
  const o = t as Record<string, unknown>;
  if (!baseFieldsValid(o)) return false;
  // ports[] mới cần direction riêng; ports[] cũ lấy fallback từ direction cấp tunnel.
  if (Array.isArray(o.ports)) {
    return o.ports.some((m) => {
      if (!hasValidPorts(m)) return false;
      const mapping = m as unknown as Record<string, unknown>;
      return isDirection(mapping.direction) || isDirection(o.direction);
    });
  }
  // legacy cũ nhất: direction + localPort/remotePort.
  return (
    isDirection(o.direction) &&
    hasValidPorts({ local: o.localPort, remote: o.remotePort })
  );
}

/** Why an item is invalid — surfaced in the corrupt placeholder. */
function invalidReason(t: unknown): string {
  if (typeof t !== "object" || t === null) return "not an object";
  const o = t as Record<string, unknown>;
  if (!baseFieldsValid(o)) return "missing/invalid base fields";
  if (Array.isArray(o.ports)) {
    return o.ports.length === 0
      ? "ports[] is empty"
      : "no valid port mapping (all mappings invalid)";
  }
  return "invalid legacy shape (direction/localPort/remotePort)";
}

/**
 * A visible, disabled placeholder standing in for an unreadable stored item
 * (#12). It keeps the item's real `id` when recoverable so:
 *  - the menu bar still shows it (surfaced, not silently dropped), and
 *  - startManager loop-2 sees `tunnels.find(t => t.id === id)` hit this item
 *    → its live ssh is NOT treated as an orphan and killed merely because the
 *    config dropped out.
 * `corrupt` carries the reason; ssh-side code skips stale-entry cleanup +
 * spawn for it (loop-1 guard / spawn guard).
 */
function corruptPlaceholder(item: unknown, index: number): TunnelConfig {
  const o =
    typeof item === "object" && item !== null
      ? (item as Record<string, unknown>)
      : null;
  const id =
    o && typeof o.id === "string" && o.id !== ""
      ? o.id
      : `corrupt-item-${index}`;
  const reason = invalidReason(item);
  const rawName = o && typeof o.name === "string" ? o.name : "";
  const name =
    o &&
    typeof o.corrupt === "string" &&
    rawName.startsWith(CORRUPT_NAME_PREFIX)
      ? rawName // already a persisted placeholder — reuse name verbatim (no compounding prefix)
      : `${CORRUPT_NAME_PREFIX}${rawName || id || "unknown"}${CORRUPT_NAME_SUFFIX}`;
  return {
    id,
    name,
    host: id, // subtitle fodder only — identifies the item; never spawned
    ports: [],
    keyPath: CORRUPT_KEYPATH,
    enabled: false,
    attempts: 0,
    corrupt: reason,
  };
}

/**
 * Is `item` already a well-formed persisted placeholder? If so, re-parsing it
 * is a pass-through — NOT a rewrite — so callers must NOT flag `migrated`
 * (otherwise every loadTunnels would save-back → a LocalStorage write every
 * mount ~30s forever: write amplification).
 */
function isWellFormedPlaceholder(item: unknown): boolean {
  if (typeof item !== "object" || item === null) return false;
  const o = item as Record<string, unknown>;
  return (
    typeof o.corrupt === "string" &&
    o.keyPath === CORRUPT_KEYPATH &&
    o.enabled === false &&
    Array.isArray(o.ports) &&
    o.ports.length === 0 &&
    typeof o.name === "string" &&
    o.name.startsWith(CORRUPT_NAME_PREFIX)
  );
}

export interface ParsedTunnels {
  tunnels: TunnelConfig[];
  /** true when any item/field was migrated or rewritten — callers may save back. */
  migrated: boolean;
}

/**
 * Parse the stored JSON string.
 * - `null`   → JSON.parse threw (storage corrupt) — callers must treat as
 *              unreadable, NOT as "empty list" (F-RR4/#3).
 * - `{tunnels:[], migrated:false}` → valid empty / nothing stored.
 *
 * Validity rules (#12): an item with ≥1 valid mapping keeps only the valid
 * mappings (invalid ones dropped, migrated=true). An item where EVERY mapping
 * is invalid is NOT dropped — it becomes a corrupt placeholder so it is
 * surfaced in the UI and its live ssh is protected.
 */
export function parseTunnelsRaw(raw: string): ParsedTunnels | null {
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return null;
  }
  if (!Array.isArray(parsed)) return null; // non-array stored value = corrupt, not empty
  let migrated = false;
  const result: TunnelConfig[] = [];
  for (const [index, item] of parsed.entries()) {
    if (!isValidTunnel(item)) {
      // #12: previously `continue` silently dropped the tunnel → invisible in
      // UI → its healthy ssh was killed as an "orphan" by startManager loop-2,
      // and the next migration save-back erased it permanently. Surface it.
      result.push(corruptPlaceholder(item, index));
      // An already well-formed persisted placeholder is a pass-through — no
      // rewrite happened, so no save-back (write amplification guard).
      if (!isWellFormedPlaceholder(item)) migrated = true;
      continue;
    }
    const o = item as Record<string, unknown>;
    let ports: PortMapping[];
    if (Array.isArray(o.ports)) {
      ports = o.ports.flatMap((m): PortMapping[] => {
        if (!hasValidPorts(m)) {
          migrated = true;
          return [];
        }
        const rawMapping = m as unknown as Record<string, unknown>;
        const direction = isDirection(rawMapping.direction)
          ? rawMapping.direction
          : isDirection(o.direction)
            ? o.direction
            : null;
        if (!direction) {
          migrated = true;
          return [];
        }
        if (!isDirection(rawMapping.direction)) migrated = true;
        return [{ local: m.local, remote: m.remote, direction }];
      });
      // isValidTunnel guaranteed ≥1 valid mapping → ports.length > 0 always.
    } else {
      // legacy → migrate
      ports = [
        {
          local: o.localPort as number,
          remote: o.remotePort as number,
          direction: o.direction as TunnelDirection,
        },
      ];
      migrated = true;
    }
    const rest: Record<string, unknown> = { ...o };
    if ("direction" in rest) migrated = true;
    delete rest.direction;
    delete rest.localPort; // legacy fields — không được xuất hiện trong config mới
    delete rest.remotePort;
    // #8: nextRetryAt rides `rest` but must be COERCED like attempts — a
    // non-finite stored value would otherwise reach retryGate raw: NaN fails
    // every comparison (spawns during backoff) and a garbage huge number
    // wedges the tunnel until a user toggle. Keep only finite numbers; a
    // present-but-invalid value is a real rewrite → save-back cleans storage.
    const nextRetryAt =
      typeof rest.nextRetryAt === "number" && Number.isFinite(rest.nextRetryAt)
        ? rest.nextRetryAt
        : undefined;
    if ("nextRetryAt" in rest && nextRetryAt === undefined) migrated = true;
    delete rest.nextRetryAt;
    // `corrupt` is derived-only: it must NEVER survive on a structurally valid
    // item — a placeholder edited to a valid config would otherwise keep the
    // marker and every corrupt-guard (spawn/adopt/reconnect) would suppress it
    // forever (P2). Stripping it is a real rewrite → save-back.
    if ("corrupt" in rest) {
      migrated = true;
      delete rest.corrupt;
    }
    result.push({
      ...(rest as unknown as Omit<
        TunnelConfig,
        "ports" | "attempts" | "enabled"
      >),
      ports,
      enabled: Boolean(o.enabled),
      attempts:
        typeof o.attempts === "number" && Number.isFinite(o.attempts)
          ? o.attempts
          : 0,
      ...(nextRetryAt === undefined ? {} : { nextRetryAt }),
    });
  }
  return { tunnels: result, migrated };
}

/**
 * Save-back merge for loadTunnels' migration write (variant of mergeTunnels —
 * mergeTunnels itself stays the single owner of updateTunnels semantics; this
 * variant is needed because the migration has NO `TunnelConfig`-typed base to
 * field-diff against: it rewrote raw `unknown` legacy/corrupt items).
 *
 * Same membership contract: items absent from `fresh` are NOT resurrected
 * (a concurrent delete wins); `fresh`-only items are appended verbatim (a
 * concurrent add survives). For items in both, the migrated value wins
 * wholesale — this is a full-item rewrite, not a field patch.
 */
export function mergeMigrationSaveback(
  migrated: TunnelConfig[],
  fresh: TunnelConfig[],
): TunnelConfig[] {
  const freshById = new Map(fresh.map((t) => [t.id, t]));
  const out = migrated.filter((t) => freshById.has(t.id));
  for (const ft of fresh) {
    if (!migrated.some((t) => t.id === ft.id)) out.push(ft);
  }
  return out;
}

/**
 * Merge-by-id + field-diff (LocalStorage has NO atomic primitive — this is the
 * honest bound). `base` is what the mutator started from; `mutated` is what it
 * wants written; `fresh` is a second read taken just before the write.
 *
 * Rules:
 *  - order/membership: `mutated` is authoritative (add/remove intent wins),
 *    EXCEPT two concurrent-writer cases:
 *      - items present in `fresh` but absent from `base` are preserved at
 *        the end (concurrent adds by another process survive — finding #4);
 *      - an item present in `base` AND `mutated` but ABSENT from `fresh` is
 *        dropped (a concurrent DELETE wins over our update — routed C2 item;
 *        distinct from a mutator-ADDED id, which is absent from `base` and
 *        still lands).
 *  - same id in both: only the fields the mutator CHANGED vs `base` override;
 *    untouched fields keep the `fresh` value → a concurrent patch to another
 *    field of the same tunnel survives.
 *
 * Residual (documented, unfixable without a lock primitive): if another writer
 * commits a change to the SAME field between our two reads, the last writer
 * wins. The window is shrunk to getItem→setItem, disjoint writes can no
 * longer clobber, and a delete committed inside the window is honored.
 */
export function mergeTunnels(
  base: TunnelConfig[],
  mutated: TunnelConfig[],
  fresh: TunnelConfig[],
): TunnelConfig[] {
  const baseById = new Map(base.map((t) => [t.id, t]));
  const freshById = new Map(fresh.map((t) => [t.id, t]));
  const out: TunnelConfig[] = [];
  for (const mt of mutated) {
    const b = baseById.get(mt.id);
    const f = freshById.get(mt.id);
    if (b && !f) continue; // concurrently-DELETED in the gap — deletion wins, never resurrect
    out.push(b && f ? mergeTunnelFields(b, mt, f) : mt);
  }
  for (const ft of fresh) {
    if (!baseById.has(ft.id) && !mutated.some((t) => t.id === ft.id)) {
      out.push(ft); // concurrently-added tunnel — preserve verbatim
    }
  }
  return out;
}

// `corrupt` participates in the field-diff like any field: all three arrays
// are loadTunnels outputs where corrupt is derived-only (stripped on valid
// items, set on placeholders), so a mutator that un-corrupts an item wins over
// a stale fresh value, and nothing can introduce corrupt onto a valid item.
const FIELD_KEYS: (keyof TunnelConfig)[] = [
  "name",
  "host",
  "ports",
  "keyPath",
  "enabled",
  "attempts",
  "nextRetryAt",
  "lastError",
  "corrupt",
];

function deepEqual(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (
    typeof a !== typeof b ||
    typeof a !== "object" ||
    a === null ||
    b === null
  )
    return false;
  if (Array.isArray(a) !== Array.isArray(b)) return false;
  if (Array.isArray(a) && Array.isArray(b)) {
    if (a.length !== b.length) return false;
    return a.every((v, i) => deepEqual(v, b[i]));
  }
  const ao = a as Record<string, unknown>;
  const bo = b as Record<string, unknown>;
  const aKeys = Object.keys(ao);
  const bKeys = Object.keys(bo);
  if (aKeys.length !== bKeys.length) return false;
  return aKeys.every((k) => k in bo && deepEqual(ao[k], bo[k]));
}

/** Keep `fresh`'s value for every field the mutator did NOT change vs `base`. */
function mergeTunnelFields(
  base: TunnelConfig,
  mutated: TunnelConfig,
  fresh: TunnelConfig,
): TunnelConfig {
  const out: TunnelConfig = { ...fresh, id: mutated.id };
  for (const key of FIELD_KEYS) {
    if (!deepEqual(mutated[key], base[key])) {
      (out as unknown as Record<string, unknown>)[key] = mutated[key];
    }
  }
  return out;
}
