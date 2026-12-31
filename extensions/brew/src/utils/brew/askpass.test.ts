import { spawn } from "node:child_process";
import { chmodSync, existsSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

/** Runs the real script with a stand-in for the password dialog. */
describe("askpass.sh", () => {
  let dir: string;
  let lease: string;
  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), "askpass-"));
    lease = join(dir, "lease");
    writeFileSync(lease, "");
  });
  afterEach(() => rmSync(dir, { recursive: true, force: true }));

  const ask = (dialog: string, env: NodeJS.ProcessEnv = { BREW_ASKPASS_LEASE: lease }) => {
    writeFileSync(join(dir, "osascript"), `#!/bin/sh\n${dialog}\n`);
    chmodSync(join(dir, "osascript"), 0o755);
    const proc = spawn("/bin/sh", ["assets/askpass.sh"], {
      env: { PATH: `${dir}:/usr/bin:/bin`, ...env },
    });
    let stdout = "";
    proc.stdout.on("data", (data) => (stdout += data));
    return new Promise<{ code: number | null; stdout: string }>((resolve) =>
      proc.on("close", (code) => resolve({ code, stdout })),
    );
  };

  it("passes the password on unchanged, with or without a lease", async () => {
    const dialog = `printf '%s\\n' 'a\\b:c  d'`;
    expect(await ask(dialog)).toEqual({ code: 0, stdout: "a\\b:c  d\n" });
    expect(await ask(dialog, {})).toEqual({ code: 0, stdout: "a\\b:c  d\n" });
  });

  it("closes the dialog when the run is canceled, and gives sudo nothing", async () => {
    const answer = ask(`exec sleep 4`);
    setTimeout(() => rmSync(lease), 300);
    const before = Date.now();
    expect(await answer).toEqual({ code: 1, stdout: "" });
    expect(Date.now() - before).toBeLessThan(2500);
  });

  it("drops a password entered after the cancel", async () => {
    expect(await ask(`rm "$BREW_ASKPASS_LEASE"; echo secret`)).toEqual({ code: 1, stdout: "" });
  });

  it("never opens the dialog for a run that is already canceled", async () => {
    rmSync(lease);
    expect(await ask(`touch "${join(dir, "opened")}"; echo secret`)).toEqual({ code: 1, stdout: "" });
    expect(existsSync(join(dir, "opened"))).toBe(false);
  });
});
