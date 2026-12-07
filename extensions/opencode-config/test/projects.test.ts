import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  combineProjects,
  listFolders,
  parseRoots,
  pinProject,
  ProjectList,
  removeProject,
  scanForProjects,
} from "../src/lib/projects";
import { tempDir } from "./helpers";

function touch(file: string) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, "{}");
}

describe("scanForProjects", () => {
  it("finds folders with OpenCode config, skipping hidden and dependency folders", async () => {
    const root = tempDir();
    touch(path.join(root, "a", "opencode.json"));
    touch(path.join(root, "group", "b", "opencode.jsonc"));
    fs.mkdirSync(path.join(root, "c", ".opencode"), { recursive: true });
    touch(path.join(root, "a", "node_modules", "dep", "opencode.json"));
    touch(path.join(root, ".hidden", "opencode.json"));
    touch(path.join(root, "deep", "1", "2", "3", "4", "opencode.json"));

    const found = await scanForProjects([root], 3);
    expect(found.map((d) => path.relative(root, d)).sort()).toEqual(["a", "c", "group/b"]);
  });
});

describe("project list", () => {
  it("parses comma-separated roots with ~", () => {
    expect(parseRoots(" ~/Projects, /tmp/x ,, ~/Projects", "/Users/dev")).toEqual(["/Users/dev/Projects", "/tmp/x"]);
    expect(parseRoots(undefined)).toEqual([]);
  });

  it("combines pinned and discovered projects without hidden ones", () => {
    const list = { pinned: ["/p/zeta"], hidden: ["/p/hidden"] };
    expect(combineProjects(list, ["/p/alpha", "/p/hidden", "/p/zeta"])).toEqual([
      { dir: "/p/alpha", source: "discovered" },
      { dir: "/p/zeta", source: "pinned" },
    ]);
  });

  it("pins, unhides and removes projects", () => {
    let list: ProjectList = { pinned: [], hidden: ["/p/a"] };
    list = pinProject(list, "/p/a");
    expect(list).toEqual({ pinned: ["/p/a"], hidden: [] });
    list = removeProject(list, "/p/a");
    expect(list).toEqual({ pinned: [], hidden: ["/p/a"] });
  });
});

describe("folder browser", () => {
  it("lists folders like Finder, marking the ones with OpenCode config", async () => {
    const home = tempDir();
    for (const dir of ["app 10", "app 2", ".hidden", "Library", "with-config/.opencode"]) {
      fs.mkdirSync(path.join(home, dir), { recursive: true });
    }
    fs.writeFileSync(path.join(home, "file.txt"), "");
    fs.symlinkSync(path.join(home, "app 2"), path.join(home, "link"));
    fs.symlinkSync(path.join(home, "file.txt"), path.join(home, "file-link"));

    const names = (items: { name: string }[]) => items.map((i) => i.name);
    const folders = await listFolders(home, { home });
    expect(names(folders)).toEqual(["app 2", "app 10", "link", "with-config"]);
    expect(folders.filter((f) => f.hasConfig).map((f) => f.name)).toEqual(["with-config"]);
    expect(names(await listFolders(home, { home, showHidden: true }))).toEqual([
      ".hidden",
      "app 2",
      "app 10",
      "Library",
      "link",
      "with-config",
    ]);
  });
});
