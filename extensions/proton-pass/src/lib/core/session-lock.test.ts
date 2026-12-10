import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { CommandDescriptor } from "./exec";
import { createPassCliAdapter } from "./adapter";
import {
  changeLockCode,
  changeLockDelay,
  createLock,
  lockCodeCommandLine,
  lockDelayCommandLine,
  removeLockCommandLine,
  removeSessionLock,
} from "./session-lock";
import { UnlockOptions } from "./unlock";
import { PassCliError } from "../types";

const fakeCli = resolve("src/lib/testing/fake-pass-cli.mjs");
const command: CommandDescriptor = { file: process.execPath, args: [fakeCli, "session-lock"] };
const LOCK_CODE = "example-123";
const NEW_CODE = "example-456";
// pass-cli gets the code in a terminal of its own, which only macOS's `script` provides.
const onMac = { skip: process.platform !== "darwin" };

interface FakeSession {
  code?: string;
  seconds?: number;
  locked?: boolean;
  ended?: boolean;
  removeFails?: "refused" | "answer-lost" | "hang";
  createFails?: "refused" | "answer-lost" | "hang";
  checkFails?: boolean;
}

const locked5Minutes: FakeSession = { code: LOCK_CODE, seconds: 300 };

/** Runs on a session kept in a file by the fake pass-cli, then tells what it became and which commands ran. */
async function onSession<T>(session: FakeSession, run: (options: UnlockOptions) => Promise<T>) {
  const dir = mkdtempSync(join(tmpdir(), "pass-session-lock-"));
  const [state, log] = [join(dir, "session.json"), join(dir, "calls.log")];
  writeFileSync(state, JSON.stringify(session));
  writeFileSync(log, "");
  try {
    let result: T | undefined;
    let error: unknown;
    try {
      result = await run({ env: { ...process.env, FAKE_PASS_CLI_STATE: state, FAKE_PASS_CLI_LOG: log } });
    } catch (thrown) {
      error = thrown;
    }
    const calls = readFileSync(log, "utf8").trim().split("\n").filter(Boolean);
    const after = JSON.parse(readFileSync(state, "utf8")) as FakeSession;
    return {
      result,
      error: error as PassCliError | undefined,
      lock: { code: after.code, seconds: after.seconds },
      calls: calls.map((call) => (JSON.parse(call) as { args: string[] }).args.slice(0, 2).join(" ")),
      log: calls.join("\n"),
    };
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

const change =
  (code: string, seconds: number, more: UnlockOptions = {}) =>
  (options: UnlockOptions) =>
    changeLockDelay(command, code, seconds, { ...options, ...more });

test("changes the lock's delay and keeps its code, which is in no argument or environment", onMac, async () => {
  const { result, error, lock, calls, log } = await onSession(locked5Minutes, change(LOCK_CODE, 600));
  assert.equal(error, undefined);
  assert.equal(result?.state, "changed");
  assert.deepEqual(lock, { code: LOCK_CODE, seconds: 600 });
  assert.deepEqual(calls, ["session unlock", "session remove-lock", "session create-lock"]);
  assert.ok(log.includes('"--idle-timeout","600"'));
  assert.ok(!log.includes(LOCK_CODE));
});

test("a locked session is unlocked first, with the code typed once", onMac, async () => {
  const { result, error, lock } = await onSession({ ...locked5Minutes, locked: true }, change(LOCK_CODE, 30));
  assert.equal(error, undefined);
  assert.equal(result?.state, "changed");
  assert.deepEqual(lock, { code: LOCK_CODE, seconds: 30 });
});

test(
  "a wrong code changes nothing and says why, without the code, whether the session is locked or not",
  onMac,
  async () => {
    for (const isLocked of [false, true]) {
      const { error, lock, calls } = await onSession(
        { ...locked5Minutes, locked: isLocked },
        change("example-999", 600),
      );
      assert.ok(error instanceof PassCliError, String(error));
      assert.match(error.message, /InvalidValue/);
      assert.ok(!error.message.includes("example-999"), error.message);
      assert.ok(!error.message.includes("Enter lock code"), error.message);
      assert.deepEqual(lock, { code: LOCK_CODE, seconds: 300 });
      // One attempt only.
      assert.equal(calls[calls.length - 1], isLocked ? "session unlock" : "session remove-lock");
    }
  },
);

test("a lock already gone is never created with a code that nothing checked", onMac, async () => {
  const { error, lock, calls } = await onSession({}, change("example-999", 600));
  assert.match(String(error?.message), /Session has no lock/);
  assert.deepEqual(lock, { code: undefined, seconds: undefined });
  assert.ok(!calls.includes("session create-lock"));
});

test(
  "a lock that can't be created again is reported as removed, and can be created with the same code",
  onMac,
  async () => {
    const { result, error, lock } = await onSession(
      { ...locked5Minutes, createFails: "refused" },
      change(LOCK_CODE, 600),
    );
    assert.equal(error, undefined);
    assert.ok(result?.state === "lock_removed");
    assert.equal(result.reason.type, "network_error");
    assert.deepEqual(lock, { code: undefined, seconds: undefined });

    const again = await onSession({}, (options) => createLock(command, LOCK_CODE, 600, options));
    assert.equal(again.error, undefined);
    assert.deepEqual(again.lock, { code: LOCK_CODE, seconds: 600 });
  },
);

test(
  "a removal or a creation that Proton did, but pass-cli failed to confirm, isn't taken for a failure",
  onMac,
  async () => {
    for (const failure of ["answer-lost", "hang"] as const) {
      const removal = await onSession(
        { ...locked5Minutes, removeFails: failure },
        change(LOCK_CODE, 600, { timeout: 1_500 }),
      );
      assert.equal(removal.error, undefined);
      assert.equal(removal.result?.state, "changed");
      assert.deepEqual(removal.lock, { code: LOCK_CODE, seconds: 600 });

      const creation = await onSession(
        { ...locked5Minutes, createFails: failure },
        change(LOCK_CODE, 600, { timeout: 1_500 }),
      );
      assert.equal(creation.error, undefined);
      assert.equal(creation.result?.state, "changed");
      assert.deepEqual(creation.lock, { code: LOCK_CODE, seconds: 600 });
    }
  },
);

test(
  "a lock that pass-cli can't say is there, after a creation Proton may have done, is never reported as removed",
  onMac,
  async () => {
    // Proton created the lock, but its answer and the check after it were both lost, e.g. offline.
    for (const failure of ["answer-lost", "refused"] as const) {
      const unknown = await onSession(
        { ...locked5Minutes, createFails: failure, checkFails: true },
        change(LOCK_CODE, 600),
      );
      assert.equal(unknown.result, undefined);
      assert.ok(unknown.error instanceof PassCliError);
      assert.doesNotMatch(unknown.error.message, /example-/);
    }

    const changedCode = await onSession(
      { ...locked5Minutes, createFails: "answer-lost", checkFails: true },
      (options) => changeLockCode(command, LOCK_CODE, NEW_CODE, 300, options),
    );
    assert.equal(changedCode.result, undefined);
    assert.ok(changedCode.error instanceof PassCliError);
  },
);

test("a removal that failed leaves the lock as it was", onMac, async () => {
  const { error, lock, calls } = await onSession({ ...locked5Minutes, removeFails: "refused" }, change(LOCK_CODE, 600));
  assert.equal(error?.type, "network_error");
  assert.deepEqual(lock, { code: LOCK_CODE, seconds: 300 });
  assert.ok(!calls.includes("session create-lock"));
});

test("creates a lock, and an existing one stays as it is", onMac, async () => {
  const created = await onSession({}, (options) => createLock(command, LOCK_CODE, 900, options));
  assert.equal(created.error, undefined);
  assert.deepEqual(created.lock, { code: LOCK_CODE, seconds: 900 });
  assert.ok(!created.log.includes(LOCK_CODE));

  const existing = await onSession(locked5Minutes, (options) => createLock(command, "example-999", 900, options));
  assert.match(String(existing.error?.message), /Session already has a lock/);
  assert.deepEqual(existing.lock, { code: LOCK_CODE, seconds: 300 });
});

test("a session ended by Proton counts as logged out", onMac, async () => {
  const changed = await onSession({ ...locked5Minutes, ended: true }, change(LOCK_CODE, 600));
  assert.equal(changed.error?.type, "not_authenticated");
  const created = await onSession({ ended: true }, (options) => createLock(command, LOCK_CODE, 600, options));
  assert.equal(created.error?.type, "not_authenticated");
  const removed = await onSession({ ...locked5Minutes, ended: true }, remove(LOCK_CODE));
  assert.equal(removed.error?.type, "not_authenticated");
  const recoded = await onSession({ ...locked5Minutes, ended: true }, recode(LOCK_CODE, NEW_CODE));
  assert.equal(recoded.error?.type, "not_authenticated");
});

const recode =
  (code: string, newCode: string, more: UnlockOptions = {}) =>
  (options: UnlockOptions) =>
    changeLockCode(command, code, newCode, 300, { ...options, ...more });

const remove =
  (code: string, more: UnlockOptions = {}) =>
  (options: UnlockOptions) =>
    removeSessionLock(command, code, { ...options, ...more });

const noLock = { code: undefined, seconds: undefined };

test(
  "changes the lock's code and keeps its delay, with neither code in an argument or the environment",
  onMac,
  async () => {
    for (const isLocked of [false, true]) {
      const { result, error, lock, calls, log } = await onSession(
        { ...locked5Minutes, locked: isLocked },
        recode(LOCK_CODE, NEW_CODE),
      );
      assert.equal(error, undefined);
      assert.equal(result?.state, "changed");
      assert.deepEqual(lock, { code: NEW_CODE, seconds: 300 });
      assert.deepEqual(calls, ["session unlock", "session remove-lock", "session create-lock"]);
      assert.ok(log.includes('"--idle-timeout","300"'));
      assert.ok(!log.includes(LOCK_CODE) && !log.includes(NEW_CODE));
    }
  },
);

test("a wrong current code leaves the lock's code as it is, and neither code is in the reason", onMac, async () => {
  const { error, lock, calls } = await onSession(locked5Minutes, recode("example-999", NEW_CODE));
  assert.ok(error instanceof PassCliError, String(error));
  assert.match(error.message, /InvalidValue/);
  assert.ok(!error.message.includes("example-"), error.message);
  assert.deepEqual(lock, { code: LOCK_CODE, seconds: 300 });
  assert.ok(!calls.includes("session create-lock"));
});

test(
  "a new code that can't be set is reported as a removed lock, and one set unconfirmed as changed",
  onMac,
  async () => {
    const refused = await onSession({ ...locked5Minutes, createFails: "refused" }, recode(LOCK_CODE, NEW_CODE));
    assert.equal(refused.error, undefined);
    assert.ok(refused.result?.state === "lock_removed");
    assert.equal(refused.result.reason.type, "network_error");
    assert.deepEqual(refused.lock, noLock);

    const lost = await onSession(
      { ...locked5Minutes, createFails: "answer-lost" },
      recode(LOCK_CODE, NEW_CODE, { timeout: 1_500 }),
    );
    assert.equal(lost.result?.state, "changed");
    assert.deepEqual(lost.lock, { code: NEW_CODE, seconds: 300 });
  },
);

test("removes the lock of a session, locked or not, with the code in no argument or environment", onMac, async () => {
  for (const isLocked of [false, true]) {
    const { error, lock, calls, log } = await onSession({ ...locked5Minutes, locked: isLocked }, (options) =>
      createPassCliAdapter(command, { env: options.env }).removeLock(LOCK_CODE),
    );
    assert.equal(error, undefined);
    assert.deepEqual(lock, noLock);
    assert.deepEqual(calls, ["session unlock", "session remove-lock"]);
    assert.ok(!log.includes(LOCK_CODE));
  }
});

test("a wrong code leaves the lock in place, and a session without a lock says so", onMac, async () => {
  const wrong = await onSession(locked5Minutes, remove("example-999"));
  assert.ok(wrong.error instanceof PassCliError, String(wrong.error));
  assert.match(wrong.error.message, /InvalidValue/);
  assert.ok(!wrong.error.message.includes("example-999"), wrong.error.message);
  assert.deepEqual(wrong.lock, { code: LOCK_CODE, seconds: 300 });
  // One attempt only.
  assert.deepEqual(wrong.calls, ["session unlock", "session remove-lock"]);

  const none = await onSession({}, remove(LOCK_CODE));
  assert.match(String(none.error?.message), /Session has no lock/);
});

test(
  "a removal that Proton did, but pass-cli failed to confirm, is done, and one it refused isn't",
  onMac,
  async () => {
    for (const failure of ["answer-lost", "hang"] as const) {
      const done = await onSession({ ...locked5Minutes, removeFails: failure }, remove(LOCK_CODE, { timeout: 1_500 }));
      assert.equal(done.error, undefined);
      assert.deepEqual(done.lock, noLock);
    }
    const refused = await onSession({ ...locked5Minutes, removeFails: "refused" }, remove(LOCK_CODE));
    assert.equal(refused.error?.type, "network_error");
    assert.deepEqual(refused.lock, { code: LOCK_CODE, seconds: 300 });
  },
);

test("the adapter reads the session's lock and its delay, without a lock check", async () => {
  const read = (session: FakeSession) =>
    onSession(session, (options) => createPassCliAdapter(command, { env: options.env }).sessionLock());
  const withLock = await read({ ...locked5Minutes, locked: true });
  assert.deepEqual(withLock.result, { hasLock: true, lockAfterSeconds: 300 });
  assert.deepEqual(withLock.calls, ["info --output"]);
  assert.deepEqual((await read({})).result, { hasLock: false });
  assert.equal((await read({ ended: true })).error?.type, "not_authenticated");
});

test("the commands for PowerShell fit on one line, so that none is typed at pass-cli's prompt, and stop at the first failure", () => {
  const cli = "C:\\Users\\someone\\O'Brien\\pass-cli.exe";
  const run = "& 'C:\\Users\\someone\\O''Brien\\pass-cli.exe' session";
  assert.equal(
    lockDelayCommandLine(cli, 600, true, "win32"),
    `${run} unlock; if ($?) { ${run} remove-lock; if ($?) { ${run} create-lock --idle-timeout 600 } }`,
  );
  assert.equal(lockDelayCommandLine(cli, 30, false, "win32"), `${run} create-lock --idle-timeout 30`);
  assert.equal(removeLockCommandLine(cli, "win32"), `${run} unlock; if ($?) { ${run} remove-lock }`);
  // The new code is asked for like the current one: the commands say when it's its turn.
  assert.equal(
    lockCodeCommandLine(cli, 300, "win32"),
    `${run} unlock; if ($?) { ${run} remove-lock; if ($?) { Write-Host 'Now enter your new lock code, twice.'; ${run} create-lock --idle-timeout 300 } }`,
  );
});
