import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

// A stand-in folder: execBrew makes the script there executable.
const assets = vi.hoisted(() => `${process.env.TMPDIR ?? "/tmp"}/brew-assets-${process.pid}`);
vi.mock("@raycast/api", () => ({ environment: { assetsPath: assets } }));
vi.mock("./paths", () => ({ brewPath: () => "/usr/bin", brewExecutable: () => "/usr/bin/true" }));
vi.mock("../preferences", () => ({ preferences: {} }));
vi.mock("../logger", () => ({ brewLogger: { log: () => {}, warn: () => {} } }));
vi.mock("../cache", () => ({ bundleIdentifier: "" }));

import { execBrew } from "./commands";

describe("the password dialog's lease", () => {
  const dir = mkdtempSync(join(tmpdir(), "lease-"));
  beforeAll(() => {
    mkdirSync(assets, { recursive: true });
    writeFileSync(join(assets, "askpass.sh"), "");
  });
  afterAll(() => [dir, assets].forEach((each) => rmSync(each, { recursive: true })));
  const raw = (cmd: string, signal: AbortSignal) => execBrew(cmd, { raw: true, signal });

  it("lasts as long as the command", async () => {
    const { stdout } = await raw(
      `test -e "$BREW_ASKPASS_LEASE" && echo "$BREW_ASKPASS_LEASE"`,
      new AbortController().signal,
    );
    expect(stdout.trim()).not.toBe("");
    expect(existsSync(stdout.trim())).toBe(false);
  });

  it("ends when the command is canceled, though its child process carries on", async () => {
    const note = join(dir, "note");
    const cancel = new AbortController();
    const run = raw(`sh -c 'echo "$BREW_ASKPASS_LEASE" > "${note}"; sleep 1' && true`, cancel.signal);
    await vi.waitFor(() => expect(readFileSync(note, "utf8")).toMatch(/\n$/));
    const lease = readFileSync(note, "utf8").trim();
    expect(existsSync(lease)).toBe(true);
    cancel.abort();
    await expect(run).rejects.toMatchObject({ name: "AbortError" });
    expect(existsSync(lease)).toBe(false);
  });
});
