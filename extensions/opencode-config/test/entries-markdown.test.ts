import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { checkEntity, listSkills, modernFrontmatter, skillTemplate } from "../src/lib/entities";
import {
  copyName,
  entryNameError,
  inheritedItems,
  listEntries,
  moveItem,
  renameChanges,
  replaceItem,
  toggleChange,
} from "../src/lib/entries";
import {
  entityFileName,
  entityFilePath,
  entityIdError,
  listMarkdownEntities,
  parseMarkdown,
  serializeMarkdown,
} from "../src/lib/markdown";
import { loadBundledSchema, tempDir } from "./helpers";

const schema = loadBundledSchema("config");

describe("listEntries", () => {
  const layers = [
    { id: "global", data: { mcp: { servers: { a: { type: "remote", url: "g" }, b: { type: "remote", url: "g" } } } } },
    { id: "project:/p", data: { mcp: { servers: { a: { type: "remote", url: "p", disabled: true } } } } },
    { id: "dot-dir:/p", data: { mcp: { servers: { c: { type: "local", command: ["x"] } } } } },
  ];

  it("lists own entries first, then entries only other files define", () => {
    const rows = listEntries(layers[1].data, ["mcp", "servers"], layers, "project:/p");
    expect(rows.map((r) => [r.name, r.own, r.source, r.disabled])).toEqual([
      ["a", true, undefined, true],
      ["c", false, "dot-dir:/p", false],
      ["b", false, "global", false],
    ]);
  });

  it("collects inherited list items in OpenCode's order", () => {
    const items = inheritedItems(
      ["permissions"],
      [
        { id: "global", data: { permissions: [1, 2] } },
        { id: "me", data: { permissions: [3] } },
        { id: "dot", data: { permissions: [4] } },
      ],
      "me",
    );
    expect(items).toEqual([
      { source: "global", item: 1 },
      { source: "global", item: 2 },
      { source: "dot", item: 4 },
    ]);
  });
});

describe("entry helpers", () => {
  it("validates names", () => {
    expect(entryNameError("", [])).toBe("Enter a name");
    expect(entryNameError(" a", [])).toMatch(/spaces/);
    expect(entryNameError("a", ["a"])).toMatch(/exists/);
    expect(entryNameError("a", ["a"], "a")).toBeUndefined();
  });

  it("finds a free copy name", () => {
    expect(copyName("x", ["x"])).toBe("x-copy");
    expect(copyName("x", ["x", "x-copy", "x-copy-2"])).toBe("x-copy-3");
  });

  it("renames by removing and re-adding", () => {
    expect(renameChanges(["m"], "a", "b", { v: 1 })).toEqual([
      { path: ["m", "a"], value: undefined },
      { path: ["m", "b"], value: { v: 1 } },
    ]);
    expect(renameChanges(["m"], "a", "a", 1)).toEqual([]);
  });

  it("toggles with the key the entry already uses", () => {
    expect(toggleChange(["s"], { enabled: true }, true)).toEqual({ path: ["s", "enabled"], value: false });
    expect(toggleChange(["s"], {}, true)).toEqual({ path: ["s", "disabled"], value: true });
    expect(toggleChange(["s"], { disabled: true }, false)).toEqual({ path: ["s", "disabled"], value: undefined });
  });

  it("moves and replaces list items", () => {
    expect(moveItem([1, 2, 3], 0, 1)).toEqual([2, 1, 3]);
    expect(moveItem([1, 2, 3], 0, -1)).toEqual([1, 2, 3]);
    expect(replaceItem([1, 2], 1, undefined)).toEqual([1]);
    expect(replaceItem([1, 2], 2, 3)).toEqual([1, 2, 3]);
  });
});

describe("markdown frontmatter", () => {
  it("parses frontmatter and body", () => {
    const parsed = parseMarkdown("---\ndescription: Hi\nmode: subagent\n---\n\nYou review code.\n");
    expect(parsed.frontmatter).toEqual({ description: "Hi", mode: "subagent" });
    expect(parsed.body).toBe("You review code.\n");
  });

  it("treats files without frontmatter as body only", () => {
    expect(parseMarkdown("Just text")).toEqual({ frontmatter: {}, body: "Just text" });
  });

  it("reports YAML errors without throwing", () => {
    expect(parseMarkdown("---\na: [\n---\nbody").error).toBeTruthy();
  });

  it("updates frontmatter in place and keeps comments", () => {
    const before = "---\n# reviewer agent\ndescription: Old\nmode: subagent\n---\n\nBody\n";
    const after = serializeMarkdown({ description: "New", mode: undefined, steps: 5 }, "New body", before);
    expect(after).toBe("---\n# reviewer agent\ndescription: New\nsteps: 5\n---\n\nNew body\n");
  });

  it("writes block-style YAML for new files and drops empty frontmatter", () => {
    expect(serializeMarkdown({ description: "A", permissions: [{ action: "edit" }] }, "Body")).toBe(
      "---\ndescription: A\npermissions:\n  - action: edit\n---\n\nBody\n",
    );
    expect(serializeMarkdown({}, "Body")).toBe("Body\n");
  });

  it("makes file names from IDs", () => {
    expect(entityFileName("Code Reviewer")).toBe("code-reviewer");
    expect(entityFileName("team/Release Bot")).toBe("team/release-bot");
  });

  it("never names a file outside the entity folder", () => {
    expect(entityIdError("../reviewer")).toBeDefined();
    expect(entityIdError("team/./x")).toBeDefined();
    expect(entityIdError("team/reviewer")).toBeUndefined();
    expect(entityFileName("../../etc/reviewer")).toBe("etc/reviewer");
    expect(entityFileName("..\\reviewer")).toBe("reviewer");
    const dir = path.join(os.tmpdir(), "agents");
    expect(entityFilePath(dir, "../reviewer")).toBe(path.join(dir, "reviewer.md"));
    expect(entityFilePath(dir, "team/../../x")).toBe(path.join(dir, "team/x.md"));
  });
});

describe("markdown entities", () => {
  it("lists nested files with path IDs; earlier folders win", async () => {
    const dir = tempDir();
    const a = path.join(dir, "agents");
    const b = path.join(dir, "agent");
    fs.mkdirSync(path.join(a, "team"), { recursive: true });
    fs.mkdirSync(path.join(b, ".hidden"), { recursive: true });
    fs.writeFileSync(path.join(a, "team", "reviewer.md"), "---\nmode: subagent\n---\nReview");
    fs.writeFileSync(path.join(a, "x.md"), "A");
    fs.writeFileSync(path.join(b, "x.md"), "B");
    fs.writeFileSync(path.join(b, ".hidden", "y.md"), "Y");
    const entities = await listMarkdownEntities([a, b]);
    expect(entities.map((e) => [e.id, e.body])).toEqual([
      ["team/reviewer", "Review"],
      ["x", "A"],
    ]);
  });

  it("finds skills in both layouts", async () => {
    const dir = tempDir();
    fs.mkdirSync(path.join(dir, "git-release"), { recursive: true });
    fs.mkdirSync(path.join(dir, "teams", "deploy"), { recursive: true });
    fs.writeFileSync(path.join(dir, "git-release", "SKILL.md"), skillTemplate("git-release", "Release things"));
    fs.writeFileSync(
      path.join(dir, "teams", "deploy", "SKILL.md"),
      "---\ndescription: d\nmetadata:\n  opencode/autoinvoke: false\n---\n",
    );
    fs.writeFileSync(path.join(dir, "flat.md"), "---\ndisable-model-invocation: true\n---\n");
    const skills = await listSkills(dir);
    expect(skills.map((s) => [s.id, s.description, s.autoInvoke])).toEqual([
      ["deploy", "d", false],
      ["flat", undefined, false],
      ["git-release", "Release things", true],
    ]);
  });
});

describe("checkEntity", () => {
  it("accepts a valid V2 agent", () => {
    const result = checkEntity(schema, "agents", "reviewer", { description: "x", mode: "subagent", steps: 3 }, "Body");
    expect(result).toEqual({ issues: [], outdated: [] });
  });

  it("reports outdated and invalid frontmatter", () => {
    const result = checkEntity(schema, "agents", "r", { mode: "sometimes", maxSteps: 3 }, "Body");
    expect(result.issues.map((i) => i.label)).toContain("mode");
    expect(result.issues.length + result.outdated.length).toBeGreaterThan(1);
  });

  it("uses the body as a command template", () => {
    expect(checkEntity(schema, "commands", "c", { description: "x" }, "Do $ARGUMENTS").issues).toEqual([]);
  });

  it("treats V1 agent frontmatter as outdated, and converts it to valid V2", () => {
    const v1 = {
      name: "Reviewer",
      description: "Reviews code",
      tools: { write: false },
      permission: { bash: { "git diff*": "allow" } },
      maxSteps: 5,
      temperature: 0.2,
      custom: "kept",
    };
    const before = checkEntity(schema, "agents", "reviewer", v1, "Body");
    expect(before.outdated).toEqual(expect.arrayContaining(["tools", "permission", "maxSteps", "temperature"]));
    expect(before.issues.map((i) => i.label)).not.toContain("permission");

    const modern = modernFrontmatter("agents", v1);
    expect(modern).toEqual({
      name: "Reviewer",
      description: "Reviews code",
      steps: 5,
      request: { body: { temperature: 0.2 } },
      permissions: [
        { action: "edit", resource: "*", effect: "deny" },
        { action: "shell", resource: "git diff*", effect: "allow" },
      ],
      custom: "kept",
    });
    const { custom, ...known } = modern;
    void custom;
    expect(checkEntity(schema, "agents", "reviewer", known, "Body")).toEqual({ issues: [], outdated: [] });
  });

  it("leaves V2 frontmatter untouched", () => {
    const v2 = { description: "x", steps: 3, hidden: false };
    expect(modernFrontmatter("agents", v2)).toEqual(v2);
  });

  it("converts a V1 command's subtask and variant", () => {
    expect(modernFrontmatter("commands", { model: "a/b", variant: "high", subtask: true })).toEqual({
      model: "a/b#high",
      subagent: true,
    });
  });
});
