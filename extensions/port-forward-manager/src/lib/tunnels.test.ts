import { test } from "node:test";
import assert from "node:assert/strict";
import {
  CORRUPT_KEYPATH,
  mergeMigrationSaveback,
  mergeTunnels,
  parseTunnelsRaw,
  stripCorruptMarker,
} from "./tunnels";
import type { TunnelConfig } from "../types";

function tunnel(over: Partial<TunnelConfig> = {}): TunnelConfig {
  return {
    id: "t1",
    name: "one",
    host: "u@h",
    ports: [{ local: 8080, remote: 80, direction: "L" }],
    keyPath: "/keys/k1",
    enabled: true,
    attempts: 0,
    ...over,
  };
}

// --- #3: corrupt JSON must surface as null, never as an empty array ---

test("parseTunnelsRaw: unparseable JSON → null (never [])", () => {
  assert.equal(parseTunnelsRaw("{corrupt"), null);
  assert.equal(parseTunnelsRaw(""), null);
  // non-array stored value is corrupt too — silently treating it as [] would
  // wipe real config on the next save.
  assert.equal(parseTunnelsRaw('{"tunnels":[]}'), null);
  assert.equal(parseTunnelsRaw('"just a string"'), null);
});

test("parseTunnelsRaw: valid empty array → [] (empty is not corrupt)", () => {
  const r = parseTunnelsRaw("[]");
  assert.ok(r);
  assert.deepEqual(r.tunnels, []);
  assert.equal(r.migrated, false);
});

// --- #12: partially-corrupt keeps valid mappings; fully-corrupt surfaces ---

test("partially-corrupt tunnel keeps only its valid mappings", () => {
  const raw = JSON.stringify([
    {
      id: "t1",
      name: "one",
      host: "u@h",
      keyPath: "/keys/k1",
      enabled: true,
      ports: [
        { local: 8080, remote: 80, direction: "L" }, // valid
        { local: 70000, remote: 80, direction: "L" }, // invalid port
        { local: 9090, remote: "x", direction: "R" }, // invalid type
      ],
    },
  ]);
  const r = parseTunnelsRaw(raw);
  assert.ok(r);
  assert.equal(r.tunnels.length, 1);
  assert.deepEqual(r.tunnels[0].ports, [
    { local: 8080, remote: 80, direction: "L" },
  ]);
  assert.equal(r.tunnels[0].corrupt, undefined); // still a real tunnel
  assert.equal(r.migrated, true); // dropped mappings → save back
});

test("fully-corrupt tunnel is surfaced as a disabled placeholder, never dropped", () => {
  const raw = JSON.stringify([
    {
      id: "bad1",
      name: "broken",
      host: "u@h",
      keyPath: "/keys/k1",
      enabled: true,
      ports: [
        { local: "abc", remote: 80, direction: "L" },
        { remote: 81, direction: "R" },
      ],
    },
    {
      id: "good1",
      name: "fine",
      host: "u@h",
      keyPath: "/keys/k2",
      enabled: true,
      ports: [{ local: 2222, remote: 22, direction: "L" }],
    },
  ]);
  const r = parseTunnelsRaw(raw);
  assert.ok(r);
  assert.equal(r.tunnels.length, 2); // NOTHING silently dropped
  const bad = r.tunnels.find((t) => t.id === "bad1");
  assert.ok(bad, "corrupt item must remain in the list (surfaced)");
  assert.equal(bad.enabled, false); // disabled — never spawnable
  assert.equal(bad.corrupt, "no valid port mapping (all mappings invalid)");
  assert.match(bad.name, /^⚠ /); // visibly marked
  assert.equal(bad.keyPath, CORRUPT_KEYPATH);
  // sentinel must be unmatchable in any real ssh cmdline (NUL can't be an argv byte)
  assert.equal(bad.keyPath.charCodeAt(0), 0);
  const good = r.tunnels.find((t) => t.id === "good1");
  assert.equal(good?.corrupt, undefined);
  assert.equal(r.migrated, true);
});

test("corrupt placeholder keeps its id → startManager loop-2 will not orphan-kill its ssh", () => {
  const raw = JSON.stringify([{ id: "keepme", ports: [] }]); // no valid base fields either
  const r = parseTunnelsRaw(raw);
  assert.ok(r);
  assert.equal(r.tunnels[0].id, "keepme"); // id preserved → tunnels.find(id) hits
  assert.equal(typeof r.tunnels[0].corrupt, "string");
});

test("re-parsing a persisted placeholder is stable (no compounding name prefix)", () => {
  const raw1 = JSON.stringify([
    { id: "x", name: "n", enabled: true, ports: [] },
  ]);
  const r1 = parseTunnelsRaw(raw1);
  assert.ok(r1);
  const r2 = parseTunnelsRaw(JSON.stringify(r1.tunnels));
  assert.ok(r2);
  assert.equal(r2.tunnels.length, 1);
  assert.equal(r2.tunnels[0].name, r1.tunnels[0].name); // ⚠ prefix applied once
  assert.equal(r2.tunnels[0].id, "x");
  assert.ok(r2.tunnels[0].corrupt);
});

test("legacy migration still works end-to-end", () => {
  const legacy = JSON.stringify([
    {
      id: "old",
      name: "legacy",
      host: "u@h",
      keyPath: "/k",
      enabled: true,
      direction: "R",
      localPort: 9000,
      remotePort: 9001,
    },
    {
      id: "mid",
      name: "midlegacy",
      host: "u@h",
      keyPath: "/k",
      enabled: false,
      direction: "L",
      ports: [{ local: 3000, remote: 3001 }],
    },
  ]);
  const r = parseTunnelsRaw(legacy);
  assert.ok(r);
  assert.equal(r.tunnels.length, 2);
  assert.deepEqual(r.tunnels[0].ports, [
    { local: 9000, remote: 9001, direction: "R" },
  ]);
  assert.deepEqual(r.tunnels[1].ports, [
    { local: 3000, remote: 3001, direction: "L" },
  ]);
  assert.equal(r.migrated, true);
});

// --- #8: nextRetryAt is coerced like attempts — garbage must not reach retryGate ---

test("parseTunnelsRaw: a finite nextRetryAt survives verbatim (no rewrite)", () => {
  const raw = JSON.stringify([{ ...tunnel(), nextRetryAt: 1_700_000_060_000 }]);
  const r = parseTunnelsRaw(raw);
  assert.ok(r);
  assert.equal(r.tunnels[0].nextRetryAt, 1_700_000_060_000);
  assert.equal(r.migrated, false); // valid value — pass-through, no save-back
});

test("parseTunnelsRaw: absent nextRetryAt → undefined", () => {
  const raw = JSON.stringify([tunnel()]);
  const r = parseTunnelsRaw(raw);
  assert.ok(r);
  assert.equal(r.tunnels[0].nextRetryAt, undefined);
  assert.equal(r.migrated, false);
});

// THE coercion core: a non-number stored value must NOT reach retryGate raw —
// a string/bool/object makes `now < nextRetryAt` comparisons undefined
// behaviour (fail-open spawn during backoff, or fail-closed wedge). Note JSON
// cannot carry NaN/Infinity (stringify → null), so the realistic stored bad
// shapes are non-number types. Present-but-invalid is a real rewrite →
// migrated=true so the save-back cleans storage.
test("parseTunnelsRaw: non-number nextRetryAt is dropped + migrated", () => {
  for (const bad of ["soon", null, true, [1_700_000_060_000], { at: 1 }]) {
    const raw = JSON.stringify([{ ...tunnel(), nextRetryAt: bad }]);
    const r = parseTunnelsRaw(raw);
    assert.ok(r, `value ${JSON.stringify(bad)}`);
    assert.equal(
      r.tunnels[0].nextRetryAt,
      undefined,
      `value ${JSON.stringify(bad)} must be dropped`,
    );
    assert.equal(
      r.migrated,
      true,
      `value ${JSON.stringify(bad)} must flag save-back`,
    );
  }
});

test("parseTunnelsRaw: nextRetryAt coerces independently of corrupt/migration handling", () => {
  // valid tunnel + valid nextRetryAt + another field needing migration →
  // nextRetryAt still lands on the rewritten item
  const raw = JSON.stringify([
    { ...tunnel(), nextRetryAt: 123, direction: "L" }, // legacy field → migrated
  ]);
  const r = parseTunnelsRaw(raw);
  assert.ok(r);
  assert.equal(r.tunnels[0].nextRetryAt, 123);
  assert.equal(r.migrated, true);
});

// --- P2: corrupt is derived-only — never survives on a valid item ---

test("a structurally VALID item with a stale corrupt field parses corrupt-free", () => {
  const raw = JSON.stringify([
    { ...tunnel(), corrupt: "stale reason from before" },
  ]);
  const r = parseTunnelsRaw(raw);
  assert.ok(r);
  assert.equal(r.tunnels[0].corrupt, undefined); // stripped — spawn/adopt not suppressed
  assert.equal(r.tunnels[0].enabled, true); // still a fully capable tunnel
  assert.equal(r.migrated, true); // stripping is a rewrite → persisted clean
});

test("round-trip: broken → placeholder → user fixes → normal enabled-capable tunnel", () => {
  const broken = JSON.stringify([
    { id: "fix1", name: "mine", enabled: true, ports: [] },
  ]);
  const r1 = parseTunnelsRaw(broken);
  assert.ok(r1 && r1.tunnels[0].corrupt); // placeholder
  // setup writes a now-VALID config over that placeholder's slot (spread keeps
  // unknown fields, incl. a stray corrupt marker — must not survive):
  const fixed = JSON.stringify([
    {
      ...r1.tunnels[0],
      name: "mine",
      host: "u@h",
      keyPath: "/keys/k",
      enabled: true,
      ports: [{ local: 8080, remote: 80, direction: "L" }],
    },
  ]);
  const r2 = parseTunnelsRaw(fixed);
  assert.ok(r2);
  assert.equal(r2.tunnels[0].id, "fix1");
  assert.equal(r2.tunnels[0].corrupt, undefined);
  assert.equal(r2.tunnels[0].enabled, true);
  assert.deepEqual(r2.tunnels[0].ports, [
    { local: 8080, remote: 80, direction: "L" },
  ]);
});

// --- P3: no write amplification — stable placeholder re-parse ---

test("re-parsing a persisted well-formed placeholder does NOT set migrated", () => {
  const r1 = parseTunnelsRaw(
    JSON.stringify([{ id: "x", name: "n", enabled: true, ports: [] }]),
  );
  assert.ok(r1);
  const r2 = parseTunnelsRaw(JSON.stringify(r1.tunnels));
  assert.ok(r2);
  assert.equal(r2.tunnels[0].name, r1.tunnels[0].name); // ⚠ prefix applied once
  assert.equal(r2.tunnels[0].id, "x");
  assert.ok(r2.tunnels[0].corrupt);
  assert.equal(r2.migrated, false); // pass-through → no save-back every mount
});

test("a NON-well-formed invalid item still rewrites (migrated) each load", () => {
  const r = parseTunnelsRaw(
    JSON.stringify([{ id: "raw1", ports: [{ local: "x" }] }]),
  );
  assert.ok(r);
  assert.equal(r.migrated, true); // placeholder rewrite persisted once
});

// --- P3: mergeMigrationSaveback — save-back merge semantics ---

test("mergeMigrationSaveback: concurrent add survives, concurrent delete wins", () => {
  const migrated = [
    tunnel({ id: "a" }),
    tunnel({ id: "b" }),
    tunnel({ id: "c" }),
  ];
  const fresh = [tunnel({ id: "a" }), tunnel({ id: "c" }), tunnel({ id: "d" })];
  const merged = mergeMigrationSaveback(migrated, fresh);
  assert.deepEqual(
    merged.map((t) => t.id),
    ["a", "c", "d"],
  ); // b dropped (concurrent delete wins), d kept (concurrent add survives)
});

// --- #4: mergeTunnels — LocalStorage merge semantics ---

test("mergeTunnels: a concurrent single-field patch preserves other writers' fields", () => {
  const base = [tunnel({ name: "old name", attempts: 3 })];
  // persistAttempts-style mutation: only attempts changed.
  const mutated = [tunnel({ name: "old name", attempts: 7 })];
  // Concurrently, setup renamed the tunnel in storage.
  const fresh = [tunnel({ name: "NEW NAME", attempts: 3 })];
  const merged = mergeTunnels(base, mutated, fresh);
  assert.equal(merged.length, 1);
  assert.equal(merged[0].attempts, 7); // our change lands
  assert.equal(merged[0].name, "NEW NAME"); // their change survives
});

test("mergeTunnels: a concurrently-added tunnel survives our write", () => {
  const base = [tunnel({ id: "a" })];
  const mutated = [tunnel({ id: "a", attempts: 5 })]; // we patched a
  const fresh = [tunnel({ id: "a" }), tunnel({ id: "b", name: "added" })];
  const merged = mergeTunnels(base, mutated, fresh);
  assert.deepEqual(merged.map((t) => t.id).sort(), ["a", "b"]);
  assert.equal(merged.find((t) => t.id === "a")?.attempts, 5);
  assert.equal(merged.find((t) => t.id === "b")?.name, "added");
});

test("mergeTunnels: mutator's delete intent is authoritative", () => {
  const base = [tunnel({ id: "a" }), tunnel({ id: "b" })];
  const mutated = [tunnel({ id: "a" })]; // we removed b
  const fresh = [tunnel({ id: "a" }), tunnel({ id: "b", name: "renamed" })];
  const merged = mergeTunnels(base, mutated, fresh);
  assert.deepEqual(
    merged.map((t) => t.id),
    ["a"],
  );
});

test("mergeTunnels: mutator's new item lands even if not in fresh", () => {
  const base = [tunnel({ id: "a" })];
  const mutated = [tunnel({ id: "a" }), tunnel({ id: "new", name: "brand" })];
  const fresh = [tunnel({ id: "a" })];
  const merged = mergeTunnels(base, mutated, fresh);
  assert.equal(merged.find((t) => t.id === "new")?.name, "brand");
});

// --- routed C2: concurrent DELETE must win — no resurrection ---

test("mergeTunnels: an item deleted concurrently (in base+mutated, absent from fresh) is dropped", () => {
  // Update path: our mutator patched tunnel "a", but another process deleted
  // "a" between our two reads. Old code pushed `mt` → the deleted tunnel
  // resurrected. Deletion wins now.
  const base = [tunnel({ id: "a" }), tunnel({ id: "b" })];
  const mutated = [tunnel({ id: "a", attempts: 5 }), tunnel({ id: "b" })];
  const fresh = [tunnel({ id: "b" })]; // "a" was deleted in the gap
  const merged = mergeTunnels(base, mutated, fresh);
  assert.deepEqual(
    merged.map((t) => t.id),
    ["b"],
    "a must stay deleted — never resurrected",
  );
});

test("mergeTunnels: a mutator-ADDED id absent from base still survives fresh deletion", () => {
  // The distinction the delete-wins rule must NOT break: our own mutator added
  // "new" (absent from base) — even if it also vanished from fresh (e.g. the
  // fresh read raced an unrelated delete), our add intent is authoritative.
  const base = [tunnel({ id: "a" })];
  const mutated = [tunnel({ id: "a" }), tunnel({ id: "new", name: "ours" })];
  const fresh = [tunnel({ id: "a" })];
  const merged = mergeTunnels(base, mutated, fresh);
  assert.equal(merged.find((t) => t.id === "new")?.name, "ours");
});

test("mergeTunnels: deleted-in-fresh item does not shadow a fresh-only survivor", () => {
  const base = [tunnel({ id: "a" })];
  const mutated = [tunnel({ id: "a" })];
  const fresh = [tunnel({ id: "c", name: "concurrent add" })];
  const merged = mergeTunnels(base, mutated, fresh);
  assert.deepEqual(
    merged.map((t) => t.id),
    ["c"],
  );
});

// --- routed C2: stripCorruptMarker — name marker must not persist on save ---

test("stripCorruptMarker strips the placeholder name marker for the edit form", () => {
  assert.equal(
    stripCorruptMarker("⚠ broken tunnel (corrupt config)"),
    "broken tunnel",
  );
  assert.equal(stripCorruptMarker("⚠ t1 (corrupt config)"), "t1");
});

test("stripCorruptMarker is a pass-through on legitimate names", () => {
  assert.equal(stripCorruptMarker("Chrome DevTools"), "Chrome DevTools");
  // a name merely containing the marker mid-string is untouched — only the
  // exact trailing suffix is stripped.
  assert.equal(
    stripCorruptMarker("my (corrupt config) notes"),
    "my (corrupt config) notes",
  );
});

test("stripCorruptMarker: partial markers are stripped independently", () => {
  assert.equal(stripCorruptMarker("⚠ half marked"), "half marked");
  assert.equal(stripCorruptMarker("tail (corrupt config)"), "tail");
});

test("mergeTunnels: key-order differences do not masquerade as changes", () => {
  const a = tunnel();
  // same tunnel, different key insertion order — must count as UNCHANGED field
  const reordered = JSON.parse(
    `{"remote":${a.ports[0].remote},"direction":"${a.ports[0].direction}","local":${a.ports[0].local}}`,
  ) as TunnelConfig["ports"][number];
  const mutated = [{ ...a, ports: [reordered] }];
  const fresh = [{ ...a, name: "CONCURRENT" }];
  const merged = mergeTunnels([a], mutated, fresh);
  assert.equal(merged[0].name, "CONCURRENT"); // fresh wins — mutator didn't really change ports
});
