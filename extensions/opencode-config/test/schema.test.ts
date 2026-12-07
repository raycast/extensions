import { describe, expect, it } from "vitest";
import {
  fieldInfo,
  findDeprecated,
  matchBranch,
  replacementFromDescription,
  resolveRef,
  schemaAt,
  topLevelFields,
} from "../src/lib/schema";
import { fixture, loadBundledSchema } from "./helpers";

const schema = loadBundledSchema("config");
const cliSchema = loadBundledSchema("cli");

describe("findDeprecated", () => {
  it("flags every outdated key in a V1 config with its replacement", () => {
    const usages = findDeprecated(schema, fixture("v1-config.jsonc"));
    const byLabel = Object.fromEntries(usages.map((u) => [u.label, u.replacement]));
    expect(byLabel).toEqual({
      autoupdate: "update",
      "compaction.prune": undefined,
      permission: "permissions",
      "mcp.playwright": "mcp.servers.playwright",
      provider: "providers",
      skills: undefined,
    });
  });

  it("finds nothing in a V2 config", () => {
    expect(findDeprecated(schema, fixture("v2-config.jsonc"))).toEqual([]);
  });

  it("doesn't report children of an outdated key separately", () => {
    const usages = findDeprecated(schema, { agent: { build: { tools: { bash: false } } } });
    expect(usages.map((u) => u.label)).toEqual(["agent"]);
  });

  it("uses description hints for replacements", () => {
    expect(replacementFromDescription("@deprecated Use 'references' field instead.")).toBe("references");
    expect(replacementFromDescription("@deprecated Use `agent` field instead.")).toBe("agent");
    expect(replacementFromDescription("Something else")).toBeUndefined();
  });
});

describe("fieldInfo", () => {
  const field = (key: string, s = schema) => topLevelFields(s).find((f) => f.key === key)!.info;

  it("describes simple fields", () => {
    expect(field("snapshots").kind).toBe("boolean");
    expect(field("update")).toMatchObject({ kind: "enum" });
    expect(field("update").enumValues).toEqual(expect.arrayContaining(["disable", "notify", "auto"]));
    expect(field("instructions").kind).toBe("string-list");
    expect(field("provider").deprecated).toBe(true);
  });

  it("unwraps nullable unions", () => {
    const theme = field("theme", cliSchema);
    expect(theme).toMatchObject({ kind: "object", nullable: true });
  });

  it("follows refs to nested fields", () => {
    const node = schemaAt(schema, ["mcp", "servers", "x", "type"], { mcp: { servers: { x: { type: "local" } } } });
    expect(node && fieldInfo(schema, node).kind).toBe("enum");
  });
});

describe("object union branches", () => {
  const schema = loadBundledSchema("config");
  /** Property names of the branch picked for `value` at a map entry under `key`. */
  const branchKeys = (key: string, value: unknown) => {
    const node = resolveRef(schema, schema.properties![key])!;
    const map = node.anyOf ? node.anyOf.find((b) => b.type === "object")! : node;
    const branch = matchBranch(schema, map.additionalProperties as never, value);
    return Object.keys(resolveRef(schema, branch)?.properties ?? {});
  };

  it("tells references by their keys, not just their type", () => {
    expect(branchKeys("references", { path: "./docs" })).toContain("path");
    expect(branchKeys("references", { path: "./docs" })).not.toContain("repository");
    expect(branchKeys("references", { repository: "github.com/a/b", branch: "main" })).toContain("repository");
    expect(branchKeys("references", "github.com/a/b")).toEqual([]);
  });

  it("tells a full LSP server from a disabled-only entry", () => {
    expect(branchKeys("lsp", { command: ["gopls"], extensions: [".go"] })).toContain("command");
    expect(branchKeys("lsp", { disabled: true })).toEqual(["disabled"]);
    // `disabled: false` doesn't fit the `enum: [true]` branch.
    expect(branchKeys("lsp", { disabled: false, command: ["x"] })).toContain("command");
  });

  it("finds settings inside the right branch", () => {
    const data = { lsp: { go: { command: ["gopls"] } } };
    expect(schemaAt(schema, ["lsp", "go", "extensions"], data)?.type).toBe("array");
  });
});
