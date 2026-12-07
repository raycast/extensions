import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { parseConfigText, readConfigFile } from "../src/lib/config-file";
import { commitChanges, planChanges, ValidationError } from "../src/lib/edit";
import { loadBundledSchema, tempDir } from "./helpers";

const schema = loadBundledSchema("config");

describe("planChanges", () => {
  it("accepts valid changes", async () => {
    const doc = await readConfigFile("/nonexistent/opencode.json");
    const plan = planChanges(doc, schema, [{ path: ["share"], value: "manual" }], "opencode");
    expect(plan.newIssues).toEqual([]);
    expect(plan.data).toEqual({ $schema: "https://opencode.ai/config.json", share: "manual" });
  });

  it("reports problems a change would introduce", async () => {
    const doc = await readConfigFile("/nonexistent/opencode.json");
    const plan = planChanges(doc, schema, [{ path: ["share"], value: "sometimes" }], "opencode");
    expect(plan.newIssues.map((i) => i.label)).toContain("share");
  });

  it("doesn't block unrelated edits on a file that already has problems", () => {
    const text = '{ "share": "sometimes" }\n';
    const doc = { path: "x", exists: true, text, ...parseConfigText(text) };
    const plan = planChanges(doc, schema, [{ path: ["snapshots"], value: true }], "opencode");
    expect(plan.newIssues).toEqual([]);
  });
});

describe("commitChanges", () => {
  it("writes valid changes and refuses invalid ones", async () => {
    const dir = tempDir();
    const file = path.join(dir, "opencode.json");
    const options = { backupDir: path.join(dir, "backups") };
    await commitChanges(file, schema, "opencode", [{ path: ["snapshots"], value: false }], options);
    expect(JSON.parse(fs.readFileSync(file, "utf8")).snapshots).toBe(false);

    await expect(
      commitChanges(file, schema, "opencode", [{ path: ["snapshots"], value: "nope" }], options),
    ).rejects.toBeInstanceOf(ValidationError);
    expect(JSON.parse(fs.readFileSync(file, "utf8")).snapshots).toBe(false);
  });
});
