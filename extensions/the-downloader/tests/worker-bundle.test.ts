// tests/worker-bundle.test.ts
import { describe, it, expect } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { buildWorker } from "../scripts/build-worker.mjs";

const root = path.resolve(".");

describe("worker bundle", () => {
  it("bundles the worker entry without Raycast or React", async () => {
    const { code } = await buildWorker({ write: false });
    expect(code).not.toMatch(/@raycast\/api|@raycast\/utils|from "react"|require\("react"\)/);
  });

  it("bundles every module step 2 hands the worker without Raycast or React", async () => {
    await expect(
      buildWorker({ entry: path.join(root, "tests/fixtures/worker-safe-entry.ts"), write: false }),
    ).resolves.toBeDefined();
  });

  it("refuses an entry that reaches @raycast/api", async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "worker-bundle-"));
    const entry = path.join(dir, "entry.ts");
    fs.writeFileSync(entry, 'import { environment } from "@raycast/api";\nconsole.log(environment);\n');
    await expect(buildWorker({ entry, write: false })).rejects.toThrow(/@raycast\/api/);
  });

  it("refuses the limits module, which reads preferences", async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "worker-bundle-"));
    const entry = path.join(dir, "entry.ts");
    fs.writeFileSync(
      entry,
      `import { limitsEnabled } from ${JSON.stringify(path.resolve("src/lib/limits.ts"))};\nconsole.log(limitsEnabled);\n`,
    );
    await expect(buildWorker({ entry, write: false })).rejects.toThrow(/@raycast\/api/);
  });
});
