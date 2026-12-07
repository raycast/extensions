import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { applyChanges, parseConfigText } from "../src/lib/config-file";
import { diffToChanges, groupForKey, MIGRATION_GROUPS, migrateConfig } from "../src/lib/migrations";
import { findDeprecated } from "../src/lib/schema";
import { validateConfig } from "../src/lib/validate";
import { fixture, fixtureText, loadBundledSchema, root } from "./helpers";

const schema = loadBundledSchema("config");
const golden = (name: string, kind: "input" | "opencode") =>
  JSON.parse(fs.readFileSync(path.join(root, "test", "fixtures", "migration", `${name}.${kind}.json`), "utf8"));

/**
 * Expected outputs are what `opencode debug config` (OpenCode 2.4.5) printed for each input,
 * with masked secrets restored and agent models in the equivalent "provider/model#variant" form.
 */
describe("migrateConfig matches OpenCode's own reading of V1 configs", () => {
  for (const name of ["probe-1", "probe-2", "probe-3"]) {
    it(name, () => {
      const result = migrateConfig(golden(name, "input"));
      const expected = golden(name, "opencode");
      // One deliberate difference: OpenCode ignores the top-level V1 `subagent_depth`, we keep it
      // working by moving it to `experimental.subagent_depth` (and say so in a note).
      if (name === "probe-1") expected.experimental = { subagent_depth: 2 };
      expect(result.data).toEqual(expected);
    });
  }

  it("leaves nothing outdated and produces a valid config", () => {
    for (const name of ["probe-1", "probe-2", "probe-3"]) {
      const { data } = migrateConfig(golden(name, "input"));
      expect(findDeprecated(schema, data)).toEqual([]);
      expect(validateConfig(schema, data).issues).toEqual([]);
    }
  });
});

describe("migration notes", () => {
  it("reports fields OpenCode ignores instead of dropping them silently", () => {
    const { notes } = migrateConfig(golden("probe-2", "input"));
    const paths = notes.map((n) => n.path);
    expect(paths).toEqual(
      expect.arrayContaining([
        "provider.acme.api",
        "provider.acme.whitelist",
        "provider.acme.blacklist",
        "provider.acme.models.m1.release_date",
        "agent.build.variant",
      ]),
    );
  });

  it("converts plugin tuples and command variants into V2 shapes", () => {
    const { data } = migrateConfig({
      plugin: ["plain-plugin", ["my-plugin", { x: 1 }], ["bare-tuple", {}]],
      command: { review: { template: "Review", model: "a/b", variant: "high", subtask: true } },
    });
    expect(data).toEqual({
      plugins: ["plain-plugin", { package: "my-plugin", options: { x: 1 } }, "bare-tuple"],
      commands: { review: { template: "Review", model: "a/b#high", subagent: true } },
    });
    expect(validateConfig(schema, data).issues).toEqual([]);
  });

  it("keeps subagent_depth working by moving it into experimental", () => {
    const { data, notes } = migrateConfig({ subagent_depth: 2 });
    expect(data).toEqual({ experimental: { subagent_depth: 2 } });
    expect(notes[0].path).toBe("subagent_depth");
  });
});

describe("migrateConfig details", () => {
  it("keeps V2 values when both old and new keys are set", () => {
    const { data, notes } = migrateConfig({ autoupdate: true, update: "notify" });
    expect(data).toEqual({ update: "notify" });
    expect(notes).toHaveLength(1);
  });

  it("puts V1-derived permission rules before existing V2 rules, so explicit V2 rules still win", () => {
    const { data } = migrateConfig({
      permission: { bash: "ask" },
      permissions: [{ action: "shell", resource: "ls *", effect: "allow" }],
    });
    expect(data.permissions).toEqual([
      { action: "shell", resource: "*", effect: "ask" },
      { action: "shell", resource: "ls *", effect: "allow" },
    ]);
  });

  it("migrates only the requested groups", () => {
    const input = fixture("v1-config.jsonc");
    const { data, groups } = migrateConfig(input, ["update"]);
    expect(groups.map((g) => g.id)).toEqual(["update"]);
    expect(data.update).toBe("auto");
    expect(data.provider).toBeDefined();
  });

  it("does nothing to a V2 config", () => {
    const input = fixture("v2-config.jsonc");
    const result = migrateConfig(input);
    expect(result.data).toEqual(input);
    expect(result.groups).toEqual([]);
  });

  it("has a group for every outdated top-level key in the schema", () => {
    const deprecated = Object.entries(schema.properties!)
      .filter(([, node]) => node.deprecated)
      .map(([key]) => key);
    expect(deprecated.filter((key) => !groupForKey(key))).toEqual([]);
    expect(new Set(MIGRATION_GROUPS.map((g) => g.id)).size).toBe(MIGRATION_GROUPS.length);
  });
});

describe("diffToChanges", () => {
  it("migrates the V1 fixture in place, keeping comments", () => {
    const text = fixtureText("v1-config.jsonc");
    const before = parseConfigText(text).data;
    const { data: after } = migrateConfig(before);
    const migratedText = applyChanges(text, diffToChanges(before, after));
    expect(parseConfigText(migratedText).data).toEqual(after);
    expect(migratedText).toContain("// Old-style (V1) config");
    expect(findDeprecated(schema, after)).toEqual([]);
  });

  it("changes only what differs", () => {
    expect(diffToChanges({ a: 1, b: { c: 1, d: 2 } }, { a: 1, b: { c: 1, e: 3 } })).toEqual([
      { path: ["b", "d"], value: undefined },
      { path: ["b", "e"], value: 3 },
    ]);
  });
});
