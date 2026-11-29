import { retryGate } from "./lifecycle";
import type { PortMapping, TunnelConfig } from "../types";

/**
 * UI state decisions — pure (no fs, child_process, LocalStorage, timers, or
 * Math.random) so the UI-state honesty fixes (bugfix-wave-1 #1/#9/#11 +
 * routed items) are unit-testable. src/setup.tsx and src/index.tsx wire these
 * to Raycast hooks/HUD and to ssh.ts runtime calls; the modules stay thin.
 *
 * Core invariants owned here:
 *  - the MERGED persisted object (fresh.enabled/attempts/nextRetryAt carried
 *    by the field-diff merge — never the mount-time `editing` snapshot) is the
 *    single source for the stop/spawn decision (#1);
 *  - restart only on CONNECTION-relevant changes — host/keyPath/ports, never
 *    name (#9);
 *  - a tunnel id absent from storage is never resurrected or spawned from a
 *    stale UI object (#11);
 *  - a `corrupt` placeholder is never toggled on (its enabled:true would be
 *    silently suppressed by the spawn guards — an "Enabled" lie).
 *
 * DECISION TIMING (accepted bound): these functions run INSIDE the
 * updateTunnels mutator — i.e. on the PRE-MERGE base read. The `tunnel` a
 * verdict returns is what the mutator WANTS written, not necessarily what
 * finally lands: mergeTunnels can still drop the item (a concurrent delete
 * in the getItem→setItem gap — deletion wins) or substitute a `fresh` field
 * value (e.g. a concurrent enabled:false). A post-decision stop/spawn may
 * therefore act on a tunnel storage just dropped or disabled — a bounded
 * ≤30s ghost (with no config the ssh has no respawn path and startManager
 * loop-2 orphan-kills it on the next relaunch), and updateTunnels' boolean
 * cannot expose the drop, so the success HUD/toast may overstate for that
 * window. This is the accepted no-CAS bound (see store.ts updateTunnels) —
 * documented, not mechanised.
 */

/* ------------------------------------------------------------------ */
/* Save (setup form)                                                    */
/* ------------------------------------------------------------------ */

/** The connection-relevant fields the setup form can edit. `name` is NOT in
 * this set — renaming a tunnel must not kill/respawn a healthy ssh (#9). */
export interface TunnelFormFields {
  name: string;
  host: string;
  ports: PortMapping[];
  keyPath: string;
}

/**
 * True when any connection-relevant field differs (host / keyPath / ports —
 * NOT name). Drives BOTH the restart decision (#9) and the retry-state reset:
 * a connection-relevant edit means the user's intent is "retry fresh" →
 * attempts resets to 0 and the persisted nextRetryAt clears; a non-connection
 * edit (rename) carries the retry state verbatim so a mid-backoff tunnel keeps
 * its deadline (routed C1 item).
 *
 * Accepted bound: a pure ports REORDER counts as changed → a conservative
 * restart (safe — the spawned ssh argv order genuinely differs).
 */
export function connectionFieldsChanged(
  prev: Pick<TunnelConfig, "host" | "keyPath" | "ports">,
  fields: TunnelFormFields,
): boolean {
  return (
    prev.host !== fields.host ||
    prev.keyPath !== fields.keyPath ||
    prev.ports.length !== fields.ports.length ||
    prev.ports.some(
      (p, i) =>
        p.local !== fields.ports[i]?.local ||
        p.remote !== fields.ports[i]?.remote ||
        p.direction !== fields.ports[i]?.direction,
    )
  );
}

export type SaveDecision =
  /**
   * `editing.id` absent from `stored` — the tunnel was deleted while the form
   * was open. Persist nothing (re-adding would resurrect a tunnel its owner
   * already removed — silently, via the old `[...fresh, config]` fallback).
   */
  | { kind: "missing"; all: TunnelConfig[] }
  /**
   * No connection-relevant field changed → persist but take NO runtime
   * action (#9): a rename must not SIGTERM a healthy ssh mid-window
   * (self-EADDRINUSE + a burned attempt).
   */
  | { kind: "idle"; all: TunnelConfig[]; tunnel: TunnelConfig }
  /**
   * Connection-relevant fields changed but the MERGED config is disabled →
   * persist + stopTunnel only: the possibly-running ssh still holds the OLD
   * host/ports/key and must not keep forwarding.
   */
  | { kind: "stop-only"; all: TunnelConfig[]; tunnel: TunnelConfig }
  /** Persist + ensureRunning(tunnel) — add-mode save. */
  | { kind: "spawn"; all: TunnelConfig[]; tunnel: TunnelConfig }
  /** Persist + stopTunnel(id) BEFORE ensureRunning(tunnel) — connection edit on an enabled tunnel. */
  | { kind: "stop-then-spawn"; all: TunnelConfig[]; tunnel: TunnelConfig };

/**
 * Build the merged save object AND the runtime decision from ONE input —
 * `stored` is the updateTunnels mutator's base read. Never decide stop/spawn
 * off the mount-time `editing` snapshot (#1): `enabled`/`attempts`/
 * `nextRetryAt` are carried from `stored`, the freshest read available at
 * decision time.
 *
 * PRE-MERGE caveat (accepted bound — see module header): `all`/`tunnel` are
 * what the mutator intends to persist; mergeTunnels may still drop the item
 * or substitute fresh field values for anything the mutator didn't touch
 * (a concurrent delete/disable in the gap). The runtime decision below keys
 * on this pre-merge object — a ≤30s ghost is possible in that window.
 */
export function decideSave(input: {
  editing: TunnelConfig | null;
  form: TunnelFormFields;
  stored: TunnelConfig[];
  newId: string;
}): SaveDecision {
  const { editing, form, stored, newId } = input;
  if (!editing) {
    const tunnel: TunnelConfig = {
      id: newId,
      name: form.name,
      host: form.host,
      ports: form.ports,
      keyPath: form.keyPath,
      enabled: true,
      attempts: 0,
    };
    return { kind: "spawn", all: [...stored, tunnel], tunnel };
  }
  const prev = stored.find((t) => t.id === editing.id);
  if (!prev) {
    return { kind: "missing", all: stored };
  }
  const changed = connectionFieldsChanged(prev, form);
  const tunnel: TunnelConfig = {
    ...prev,
    name: form.name,
    host: form.host,
    ports: form.ports,
    keyPath: form.keyPath,
    // `corrupt` is derived-only — a fixed placeholder must not keep the
    // marker (parse strips it on valid items anyway; never write it onto a
    // now-valid config). The field-diff merge treats undefined-vs-string as a
    // real change, so the clear survives.
    corrupt: undefined,
    // On a connection-relevant edit the user intent is "retry fresh": reset
    // the backoff curve (attempts 0 AND clear the persisted deadline — a
    // surviving nextRetryAt would suppress the spawn the user just asked for)
    // and clear lastError. When nothing connection-relevant changed, the
    // retry state rides through verbatim so a mid-backoff tunnel keeps its
    // persisted deadline (C1 routed item — it used to be dropped).
    attempts: changed ? 0 : prev.attempts,
    nextRetryAt: changed ? undefined : prev.nextRetryAt,
    lastError: changed ? undefined : prev.lastError,
  };
  const all = stored.map((t) => (t.id === editing.id ? tunnel : t));
  if (changed) {
    return tunnel.enabled
      ? { kind: "stop-then-spawn", all, tunnel }
      : { kind: "stop-only", all, tunnel };
  }
  return { kind: "idle", all, tunnel };
}

/* ------------------------------------------------------------------ */
/* Toggle (menu-bar item)                                               */
/* ------------------------------------------------------------------ */

export type ToggleDecision =
  /**
   * The id is absent from storage — a stale menu-bar row for a tunnel
   * deleted elsewhere. NEVER fall back to the stale row object: the old
   * `?? t` spawned a ghost tunnel that forwarded ≤30s (including any `-R`
   * exposure) before the next relaunch reaped it.
   */
  | { kind: "missing"; all: TunnelConfig[] }
  /**
   * A ⚠ corrupt placeholder is not toggleable: persisting enabled:true would
   * be silently suppressed by every spawn guard (parse-derived `corrupt`,
   * retryGate corrupt-skip) — an "Enabled" HUD that reverts on the next
   * refresh. Bail so the caller can say "fix the config first".
   */
  | { kind: "corrupt"; all: TunnelConfig[]; name: string }
  /** Persist enabled:true + reset retry state, then ensureRunning. */
  | { kind: "enable"; all: TunnelConfig[]; tunnel: TunnelConfig }
  /** Persist enabled:false, then stopTunnel. */
  | { kind: "disable"; all: TunnelConfig[]; tunnel: TunnelConfig };

/**
 * Same PRE-MERGE caveat as decideSave: the returned `tunnel` reflects the
 * base read the mutator saw — a concurrent delete/disable inside
 * updateTunnels' getItem→setItem gap can still drop or flip it after this
 * decision ran (bounded ≤30s ghost; see module header).
 */
export function decideToggle(
  stored: TunnelConfig[],
  id: string,
): ToggleDecision {
  const target = stored.find((t) => t.id === id);
  if (!target) {
    return { kind: "missing", all: stored };
  }
  if (target.corrupt) {
    return { kind: "corrupt", all: stored, name: target.name };
  }
  const tunnel: TunnelConfig = { ...target, enabled: !target.enabled };
  if (tunnel.enabled) {
    // User toggle-on = explicit retry intent: reset the backoff curve AND
    // clear the persisted deadline in the SAME patch (attempts:0 already
    // short-circuits retryGate, but a torn `attempts:0 + future nextRetryAt`
    // must never be left persisted — C1 routed item). lastError clears with
    // it, same as the old code.
    tunnel.attempts = 0;
    tunnel.nextRetryAt = undefined;
    tunnel.lastError = undefined;
    return {
      kind: "enable",
      all: stored.map((t) => (t.id === id ? tunnel : t)),
      tunnel,
    };
  }
  return {
    kind: "disable",
    all: stored.map((t) => (t.id === id ? tunnel : t)),
    tunnel,
  };
}

/* ------------------------------------------------------------------ */
/* Start All Enabled (menu-bar bulk action)                             */
/* ------------------------------------------------------------------ */

export type StartAllVerdict =
  /** The spawn gate passes → ensureRunning(clamped tunnel). */
  | { kind: "spawn"; tunnel: TunnelConfig }
  /**
   * Inside the persisted backoff window → ensureRunning is a SILENT no-op;
   * the caller must surface this honestly (HUD "retrying in Ns") — the
   * tunnel spawns on a later relaunch once the deadline passes.
   */
  | { kind: "wait"; retryAt: number }
  /** Disabled / corrupt / still at cap after clamping → nothing to do. */
  | { kind: "skip" };

/**
 * "Start All" verdict for one enabled tunnel — the SAME gate ensureRunning
 * applies, evaluated BEFORE the call so the no-op is reportable. The F-RR2
 * clamp (attempts → max-1) is applied here so the verdict matches exactly
 * what ensureRunning will do with the clamped config: a gave-up tunnel gets
 * one fresh spawn cycle; a tunnel inside a persisted backoff window does NOT
 * spawn (the ~30s relaunch cadence is the scheduler — Start-All cannot wake
 * it early, so it reports instead of implying success).
 */
export function startAllVerdict(
  tunnel: TunnelConfig,
  now: number,
  maxAttempts: number,
): StartAllVerdict {
  const clamped: TunnelConfig = {
    ...tunnel,
    attempts: Math.min(tunnel.attempts ?? 0, maxAttempts - 1),
  };
  const gate = retryGate({
    enabled: clamped.enabled,
    corrupt: clamped.corrupt,
    attempts: clamped.attempts,
    nextRetryAt: clamped.nextRetryAt,
    now,
    maxAttempts,
  });
  switch (gate.kind) {
    case "spawn-now":
      return { kind: "spawn", tunnel: clamped };
    case "wait":
      return { kind: "wait", retryAt: gate.retryAt };
    default:
      return { kind: "skip" };
  }
}

/* ------------------------------------------------------------------ */
/* Menu-bar title disambiguation (Greptile fix — duplicate names).       */
/*                                                                      */
/* Raycast menu-bar items at the same level share one action-title      */
/* namespace: two tunnels named identically render two indistinguishable */
/* rows (status AND Edit rows). Names are not unique in storage — the    */
/* honest fix is to detect collisions and let index.tsx append a         */
/* distinguishing segment to BOTH rows of each colliding tunnel; unique  */
/* names keep their current titles (zero churn).                         */
/* ------------------------------------------------------------------ */

/**
 * Names carried by ≥2 tunnels in the list — the set index.tsx uses to
 * decide which rows need a disambiguator appended. Keyed on the raw
 * persisted name (empty/whitespace names count — two unnamed tunnels
 * collide too).
 */
export function duplicateTunnelNames(tunnels: TunnelConfig[]): Set<string> {
  const counts = new Map<string, number>();
  for (const t of tunnels) {
    counts.set(t.name, (counts.get(t.name) ?? 0) + 1);
  }
  return new Set([...counts].filter(([, n]) => n > 1).map(([name]) => name));
}

/* ------------------------------------------------------------------ */
/* Setup form validation (bugfix-wave-1 #19).                            */
/*                                                                     */
/* The old order checked PORT ROWS first (parseRows) and only then       */
/* name/host/key — a user with a bad host AND a bad port row saw the     */
/* port error and never learned about the more fundamental field error.  */
/* Now field syntax (name → host → key) validates BEFORE port rows, and  */
/* errors are AGGREGATED where cheap (every check is a pure string test  */
/* — aggregating costs nothing; the fs key-file check stays in           */
/* setup.tsx because it is I/O, injected here as keyFileError).          */
/* ------------------------------------------------------------------ */

/** Một row mapping đang gõ (string — chưa parse), mirrored from setup.tsx. */
export interface PortRowInput {
  local: string;
  remote: string;
  direction: "L" | "R";
}

/** Chỉ nhận số decimal thật 1..65535 (chặn 0x10 / 1e3 / empty). */
export function parsePortInput(raw: string): number | null {
  if (!/^\d+$/.test(raw.trim())) return null;
  const n = Number(raw);
  if (!Number.isInteger(n) || n < 1 || n > 65535) return null;
  return n;
}

/**
 * Parse raw rows → mappings; fully-empty rows are skipped; duplicate bind
 * ports are rejected per direction (L binds the local port, R the remote).
 */
export function parsePortRows(rows: PortRowInput[]): {
  ports: PortMapping[];
  error: string | null;
} {
  const ports: PortMapping[] = [];
  const seen = new Set<string>();
  for (const r of rows) {
    const localS = r.local.trim();
    const remoteS = r.remote.trim();
    if (!localS && !remoteS) continue; // row trống hoàn toàn → bỏ
    const local = parsePortInput(localS);
    const remote = parsePortInput(remoteS);
    if (local === null || remote === null) {
      return {
        ports: [],
        error: "Each port mapping needs valid numbers from 1 to 65535",
      };
    }
    const bindPort = r.direction === "L" ? local : remote;
    const bindKey = `${r.direction}:${bindPort}`;
    if (seen.has(bindKey)) {
      return {
        ports: [],
        error: `Duplicate ${r.direction === "L" ? "local" : "remote"} port: ${bindPort}`,
      };
    }
    seen.add(bindKey);
    ports.push({ local, remote, direction: r.direction });
  }
  if (ports.length === 0)
    return { ports: [], error: "Add at least one port mapping" };
  return { ports, error: null };
}

/**
 * Pure field-syntax errors for ONE form — name, then host, then key, in
 * that order (#19). The fs-dependent key-file checks (existsSync + pubkey
 * header sniff) stay in the caller and arrive as `keyFileError` — injected
 * so this module stays pure. Empty `key` also reports missing-file style,
 * same as before.
 */
export function validateSetupForm(input: {
  name: string;
  host: string;
  keyPath: string;
  rows: PortRowInput[];
  /** caller-computed fs verdict for the selected key file (I/O stays outside). */
  keyFileError?: string | null;
}): { ports: PortMapping[]; errors: string[] } {
  const errors: string[] = [];
  // 1. name
  if (!input.name) errors.push("Tunnel name must not be empty");
  // 2. host
  if (!input.host.includes("@"))
    errors.push('Host must be in the form "user@host"');
  else if (input.host.startsWith("-"))
    errors.push("Host must not start with '-' (avoid SSH option injection)");
  else if (/\s/.test(input.host)) errors.push("Host must not contain spaces");
  // 3. key — syntax + injected fs verdict
  if (!input.keyPath)
    errors.push("Please select an SSH key (private key file)");
  else if (/\.pub$/i.test(input.keyPath))
    errors.push(
      "This is a PUBLIC key (.pub) — select the PRIVATE key (e.g. id_ed25519, no .pub suffix)",
    );
  else if (input.keyFileError) errors.push(input.keyFileError);
  // 4. port rows — AFTER the field errors (#19: field problems first)
  const { ports, error } = parsePortRows(input.rows);
  if (error) errors.push(error);
  return { ports, errors };
}
