import path from "node:path";
import { describe, expect, it } from "vitest";
import { ancestorsFarthestFirst, entityDir, globalConfigDir, resolveLayers } from "../src/lib/paths";

const home = "/Users/dev";

function env(files: string[], extra: NodeJS.ProcessEnv = {}) {
  const set = new Set(files);
  return { env: extra, home, platform: "darwin" as const, exists: (p: string) => set.has(p) };
}

describe("globalConfigDir", () => {
  it("defaults to ~/.config/opencode", () => {
    expect(globalConfigDir(env([]))).toBe("/Users/dev/.config/opencode");
  });

  it("honours XDG_CONFIG_HOME", () => {
    expect(globalConfigDir(env([], { XDG_CONFIG_HOME: "/xdg" }))).toBe("/xdg/opencode");
  });
});

describe("ancestorsFarthestFirst", () => {
  it("walks from the root down to the directory", () => {
    expect(ancestorsFarthestFirst("/a/b/c")).toEqual(["/", "/a", "/a/b", "/a/b/c"]);
  });
});

describe("resolveLayers", () => {
  it("returns global and system layers without a project", () => {
    const layers = resolveLayers(undefined, env(["/Users/dev/.config/opencode/opencode.jsonc"]));
    expect(layers.map((l) => l.kind)).toEqual(["global", "system"]);
    expect(layers[0]).toMatchObject({ path: "/Users/dev/.config/opencode/opencode.jsonc", exists: true });
    expect(layers[1]).toMatchObject({ path: "/Library/Application Support/opencode/opencode.json", readOnly: true });
  });

  it("orders direct files farthest → closest, then .opencode files, then system", () => {
    const project = "/Users/dev/acme/packages/web";
    const layers = resolveLayers(
      project,
      env([
        "/Users/dev/acme/opencode.json",
        "/Users/dev/acme/.opencode/opencode.json",
        "/Users/dev/acme/packages/web/opencode.jsonc",
      ]),
    );
    expect(layers.map((l) => `${l.kind} ${l.path} ${l.exists}`)).toEqual([
      "global /Users/dev/.config/opencode/opencode.json false",
      "project /Users/dev/acme/opencode.json true",
      "project /Users/dev/acme/packages/web/opencode.jsonc true",
      "dot-dir /Users/dev/acme/.opencode/opencode.json true",
      "dot-dir /Users/dev/acme/packages/web/.opencode/opencode.json false",
      "system /Library/Application Support/opencode/opencode.json false",
    ]);
  });

  it("reports duplicate json/jsonc files", () => {
    const dir = "/Users/dev/acme";
    const [, project] = resolveLayers(dir, env([path.join(dir, "opencode.json"), path.join(dir, "opencode.jsonc")]));
    expect(project.duplicates).toEqual([path.join(dir, "opencode.jsonc")]);
  });
});

describe("entityDir", () => {
  it("puts project entities under .opencode and global ones beside the config", () => {
    expect(entityDir("/p", "project", "agents")).toBe("/p/.opencode/agents");
    expect(entityDir("/p", "dot-dir", "commands")).toBe("/p/.opencode/commands");
    expect(entityDir("/g", "global", "skills")).toBe("/g/skills");
  });
});
