import { test } from "node:test";
import assert from "node:assert/strict";
import * as fs from "fs";
import * as os from "os";
import * as path from "path";
import { mutateRegistry, readRegistry } from "./pid-registry";
import type { PidRecord } from "./pid-registry";

function tmpFile(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "pforward-reg-"));
  return path.join(dir, "pforward-pids.json");
}

function rec(pid: number): PidRecord {
  return {
    pid,
    startedAt: "2026-11-29T00:00:00.000Z",
    keyPath: "/keys/id_ed25519",
  };
}

// --- finding #4: shared mutation path — concurrent-style disjoint writes all land ---

test("set then deleteIf on the same file: disjoint entries preserved", () => {
  const file = tmpFile();
  // spawn-write pattern: register a new entry
  mutateRegistry(file, [{ kind: "set", id: "a", record: rec(1111) }]);
  // delete-write pattern in a second mutation: delete a DIFFERENT id + another set
  fs.writeFileSync(file, JSON.stringify({ b: rec(2222), a: rec(1111) }));
  mutateRegistry(file, [
    { kind: "deleteIf", id: "b", expect: { pid: 2222 } },
    { kind: "set", id: "c", record: rec(3333) },
  ]);
  const reg = readRegistry(file);
  assert.equal(reg.a?.pid, 1111); // prior mutation's entry survives
  assert.equal(reg.b, undefined); // conditional delete applied
  assert.equal(reg.c?.pid, 3333); // this mutation's entry lands
});

test("each mutation reads fresh state — a pre-existing foreign entry is not clobbered", () => {
  const file = tmpFile();
  // Another process has already registered entry "foreign".
  fs.writeFileSync(file, JSON.stringify({ foreign: rec(9999) }));
  // Old-RMW bug shape would write only {mine:...} from a stale base.
  // mutateRegistry must merge: the foreign entry survives our write.
  mutateRegistry(file, [{ kind: "set", id: "mine", record: rec(5555) }]);
  const reg = readRegistry(file);
  assert.deepEqual(Object.keys(reg).sort(), ["foreign", "mine"]);
});

test("deleteIf preserves an entry that was replaced by a concurrent respawn", () => {
  const file = tmpFile();
  // On disk the entry was replaced (pid 9999) while this process inspected pid 1111.
  fs.writeFileSync(file, JSON.stringify({ t: rec(9999) }));
  mutateRegistry(file, [{ kind: "deleteIf", id: "t", expect: { pid: 1111 } }]);
  const reg = readRegistry(file);
  assert.equal(reg.t?.pid, 9999); // must NOT delete the replacement entry
});

test("deleteIf removes the entry when the pid still matches", () => {
  const file = tmpFile();
  fs.writeFileSync(file, JSON.stringify({ t: rec(1111), other: rec(7) }));
  mutateRegistry(file, [{ kind: "deleteIf", id: "t", expect: { pid: 1111 } }]);
  const reg = readRegistry(file);
  assert.equal(reg.t, undefined);
  assert.equal(reg.other?.pid, 7);
});

// --- readRegistry hardening ---

test("readRegistry drops malformed records; corrupt JSON reads as empty", () => {
  const file = tmpFile();
  fs.writeFileSync(
    file,
    JSON.stringify({
      ok: rec(1),
      noPid: { startedAt: "x", keyPath: "/k" },
      pidZero: { pid: 0, startedAt: "x", keyPath: "/k" },
      badPid: { pid: "nope", startedAt: "x", keyPath: "/k" },
    }),
  );
  const reg = readRegistry(file);
  assert.deepEqual(Object.keys(reg), ["ok"]);

  fs.writeFileSync(file, "{not json");
  assert.deepEqual(readRegistry(file), {});
  assert.deepEqual(readRegistry(tmpFile() /* nonexistent */), {});
});

// --- lockfile behaviour (deterministic, no sleeps) ---

test("a stale lockfile is broken (replaced) so the mutation proceeds", () => {
  const file = tmpFile();
  const lockPath = `${file}.lock`;
  fs.writeFileSync(lockPath, "999999"); // orphaned lock from a dead holder
  const before = fs.statSync(lockPath).ino;
  mutateRegistry(file, [{ kind: "set", id: "x", record: rec(1) }], {
    // lock is fresh (just written) — only staleMs=0 makes it breakable
    lockStaleMs: 0,
    lockMaxWaitMs: 2_000,
  });
  assert.equal(readRegistry(file).x?.pid, 1);
  // If stale-lock breaking were removed: the deadline path keeps the OLD lock
  // file on disk (same inode). A healthy run removes/replaces it.
  assert.ok(
    !fs.existsSync(lockPath) || fs.statSync(lockPath).ino !== before,
    "stale lock must be broken (removed/replaced), not left in place",
  );
});

test("a live foreign lock is NOT removed; the mutation still merges onto fresh state", () => {
  const file = tmpFile();
  const lockPath = `${file}.lock`;
  fs.writeFileSync(file, JSON.stringify({ theirs: rec(4242) }));
  fs.writeFileSync(lockPath, "999999"); // held by another live process, fresh mtime
  const before = fs.statSync(lockPath).ino;
  mutateRegistry(file, [{ kind: "set", id: "ours", record: rec(1) }], {
    lockStaleMs: 60_000, // lock is not stale
    lockMaxWaitMs: 0, // give up immediately — proceed unlocked
  });
  const reg = readRegistry(file);
  assert.equal(reg.theirs?.pid, 4242); // merge-read preserved their entry
  assert.equal(reg.ours?.pid, 1);
  assert.equal(fs.statSync(lockPath).ino, before); // foreign lock untouched
  fs.unlinkSync(lockPath);
});

test("write is atomic: no .tmp residue and JSON always complete", () => {
  const file = tmpFile();
  mutateRegistry(file, [{ kind: "set", id: "x", record: rec(1) }]);
  assert.equal(fs.existsSync(`${file}.tmp`), false);
  const parsed = JSON.parse(fs.readFileSync(file, "utf8"));
  assert.equal(parsed.x.pid, 1);
});
