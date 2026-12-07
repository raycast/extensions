import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { mergeRecent, projectFolders, recentProjects } from "../src/lib/opencode-history";
import { combineProjects } from "../src/lib/projects";
import { tempDir } from "./helpers";

describe("recent OpenCode projects", () => {
  it("merges both session tables without adding up the same sessions", () => {
    expect(
      mergeRecent([
        { dir: "/a", sessions: 2, lastUsed: 10 },
        { dir: "/b", sessions: 1, lastUsed: 30 },
        { dir: "/a", sessions: 3, lastUsed: 20 },
      ]),
    ).toEqual([
      { dir: "/b", sessions: 1, lastUsed: 30 },
      { dir: "/a", sessions: 3, lastUsed: 20 },
    ]);
  });

  it("leaves out the root, the home folder and the global config folder", () => {
    const rows = ["/", "/Users/me", "/Users/me/.config/opencode/agents", "/Users/me/app", "relative"].map((dir) => ({
      dir,
      sessions: 1,
      lastUsed: 1,
    }));
    expect(projectFolders(rows, "/Users/me", ["/Users/me/.config/opencode"]).map((r) => r.dir)).toEqual([
      "/Users/me/app",
    ]);
  });

  it("reads OpenCode's database and skips folders that no longer exist", async () => {
    const dataDir = tempDir();
    const project = tempDir();
    const db = path.join(dataDir, "opencode.db");
    const gone = path.join(dataDir, "deleted-project");
    execFileSync("/usr/bin/sqlite3", [
      db,
      `create table session_v2 (id text, parent_id text, directory text, time_updated integer);
       insert into session_v2 values ('1', null, '${project}', 100), ('2', null, '${project}', 300),
         ('3', '1', '${project}', 999), ('4', null, '${gone}', 200);`,
    ]);
    expect(await recentProjects({ dataDir, home: "/nowhere" })).toEqual([{ dir: project, sessions: 2, lastUsed: 300 }]);
    // No database, or no sqlite3: just no recent projects.
    expect(await recentProjects({ dataDir: tempDir() })).toEqual([]);
    expect(await recentProjects({ dataDir, home: "/nowhere", sqlite: "/missing/sqlite3" })).toEqual([]);
    expect(fs.existsSync(gone)).toBe(false);
  });

  it("are combined with the other projects, most recently used first", () => {
    const list = { pinned: ["/p/zeta"], hidden: ["/p/hidden"] };
    const recent = [
      { dir: "/p/zeta", sessions: 4, lastUsed: 50 },
      { dir: "/p/used", sessions: 1, lastUsed: 90 },
      { dir: "/p/hidden", sessions: 9, lastUsed: 99 },
    ];
    expect(combineProjects(list, ["/p/alpha"], recent)).toEqual([
      { dir: "/p/used", source: "recent", sessions: 1, lastUsed: 90 },
      { dir: "/p/zeta", source: "pinned", sessions: 4, lastUsed: 50 },
      { dir: "/p/alpha", source: "discovered" },
    ]);
  });
});
