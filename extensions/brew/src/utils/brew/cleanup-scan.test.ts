import { chmodSync, mkdirSync, rmSync } from "node:fs";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

const prefix = vi.hoisted(() => `${process.env.TMPDIR ?? "/tmp"}/brew-scan-${process.pid}`);
const runs = vi.hoisted(() => [] as (string | undefined)[]);
vi.mock("@raycast/api", () => ({ environment: {}, getPreferenceValues: () => ({}) }));
vi.mock("./paths", () => ({ brewPath: (path: string) => `${prefix}/${path}`, brewExecutable: () => "brew" }));
vi.mock("../logger", () => ({ actionsLogger: { log: () => {} }, brewLogger: { log: () => {}, warn: () => {} } }));
vi.mock("./progress", () => ({}));
vi.mock("../cache", () => ({}));
vi.mock("./commands", () => ({
  // Like brew: an exempt formula is left out, and so is what it still depends on.
  execBrew: async (_: string, { env }: { env: NodeJS.ProcessEnv }) => {
    runs.push(env.HOMEBREW_NO_CLEANUP_FORMULAE);
    const jq = `Would remove: ${prefix}/Cellar/jq/1.7 (1 files, 1MB)`;
    if (env.HOMEBREW_NO_CLEANUP_FORMULAE?.includes("caddy"))
      return { stdout: `==> Would autoremove 1 unneeded formula:\ngmp\n${jq}`, stderr: "" };
    const caddy = ["1.0", "2.0"].map((v) => `Would remove: ${prefix}/Cellar/caddy/${v} (1 files, 1MB)`);
    return {
      stdout: ["==> Would autoremove 2 unneeded formulae:", "oniguruma", "gmp", ...caddy, jq].join("\n"),
      stderr: `Warning: Skipping ${prefix}/Cellar/caddy/3.0: most recent version 4.0 not installed`,
    };
  },
}));

import { brewCleanupScan } from "./actions";
import { planCleanup } from "./cleanup";

describe("brewCleanupScan", () => {
  const cellar = join(prefix, "Cellar");
  beforeAll(() => {
    for (const keg of ["caddy/1.0", "caddy/2.0", "jq/1.7", "oniguruma/6.9", "gmp/6.3", "caddy/3.0"]) {
      mkdirSync(join(cellar, keg), { recursive: true });
    }
    chmodSync(join(cellar, "caddy/1.0"), 0o555);
  });
  afterAll(() => {
    chmodSync(join(cellar, "caddy/1.0"), 0o755);
    rmSync(prefix, { recursive: true });
  });

  it("asks again only to learn which dependencies stay, and keeps everything else it was told", async () => {
    const scan = await brewCleanupScan(false, []);
    expect(runs).toEqual([undefined, "caddy"]);
    const plan = planCleanup(scan.items, scan.blocked).items.map((item) => item.name);
    expect(plan.sort()).toEqual(["gmp", "jq"]);
    expect(scan.blocked.map((keg) => keg.version)).toEqual(["1.0"]);
    expect(scan.waiting.map((item) => item.version)).toEqual(["2.0"]);
    expect(scan.skipped).toMatchObject([{ name: "caddy", needsUpgrade: true }]);
  });
});
