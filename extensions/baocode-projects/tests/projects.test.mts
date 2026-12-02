import assert from "node:assert/strict";
import { test } from "node:test";
import { requestFileContents } from "../src/lib/cli-protocol.ts";
import { collectProjects, ideURL, searchProjects } from "../src/lib/projects.ts";

const data = "/Volumes/Disk/BaoCode";
const ws = `${data}/workspaces/ws1`;
const remote = "ssh://user@host:2222/repos/secret";
const state = {
  workspaces: [
    {
      id: "ws1",
      name: "组合工作区",
      path: "/previous/data/workspaces/ws1",
      folders: ["/repos/beta"],
    },
  ],
  sidebar: {
    pinnedProjects: [ws, "/repos/zeta", ws, "/hidden", remote],
    hostNames: { "user@host:2222": "研究服务器" },
    folders: ["/repos/other  ", ws, "/repos/Alpha", "/repos/beta", "/repos/last", "/hidden", remote],
    projectNames: {
      [ws]: "旧别名",
      "/repos/beta": "前端",
      "/repos/Alpha": "前端",
    },
    hiddenProjects: { "/hidden": "2026-01-01T00:00:00" },
  },
  ide: {
    recentFolders: ["/repos/beta", "/hidden", ws, "/repos/Alpha", remote],
    recentFiles: ["/file.md"],
  },
};
const projects = collectProjects(state, data);

test("Pinned, recent, and sidebar projects are deduplicated in order, excluding hidden projects", () => {
  assert.deepEqual(
    projects.map(({ group, path, name }) => [group, path, name]),
    [
      ["pinned", ws, "组合工作区"],
      ["pinned", "/repos/zeta", "zeta"],
      ["pinned", remote, "secret"],
      ["recent", "/repos/beta", "前端"],
      ["recent", "/repos/Alpha", "前端"],
      ["sidebar", "/repos/other  ", "other  "],
      ["sidebar", "/repos/last", "last"],
    ],
  );
});

test("Search matches names, aliases, directories, paths, and hosts without reordering", () => {
  for (const query of ["组合", "旧别名", "WS1", "/disk/baocode/workspaces"]) {
    assert.deepEqual(
      searchProjects(projects, query).map((p) => p.path),
      [ws],
    );
  }
  assert.deepEqual(
    searchProjects(projects, " 前端 ").map((p) => p.path),
    ["/repos/beta", "/repos/Alpha"],
  );
  assert.deepEqual(
    searchProjects(projects, "beta").map((p) => p.name),
    ["前端"],
  );
  for (const query of ["user@host", "研究服务器", "/repos/secret"]) {
    assert.deepEqual(
      searchProjects(projects, query).map((p) => p.path),
      [remote],
    );
  }
  assert.deepEqual(searchProjects(projects, "  "), projects);
  assert.deepEqual(searchProjects(projects, "missing"), []);
});

test("Missing fields and invalid values are tolerated, and recent files are ignored", () => {
  assert.deepEqual(collectProjects({}, data), []);
  assert.deepEqual(collectProjects({ sidebar: [], ide: { recentFiles: ["/readme"] } }, data), []);
  const mixed = [
    42,
    false,
    null,
    {},
    "",
    "relative",
    "~/repo",
    "file:///repo",
    "ssh://host",
    "ssh:///tmp",
    "ssh://host name/tmp",
    "ssh://-bad/tmp",
    "ssh://wsl+Ubuntu/root",
    "ssh://host/a\0b",
    "C:\\repo",
    "/bad\0path",
    "/",
  ];
  assert.deepEqual(
    collectProjects({ sidebar: { folders: mixed } }, data).map((p) => p.name),
    ["/"],
  );
});

test("CLI requests preserve SSH locations and reject additional lines", () => {
  const path = "ssh://user@host:2222/repos/my app#1+";
  assert.equal(requestFileContents(path), `/\n-n\n${path}\n`);
  for (const invalid of ["/local/project", "ssh://host/a\nb", "ssh://host/a\0b"]) {
    assert.throws(() => requestFileContents(invalid));
  }
});

test("IDE URLs encode special characters as a single path parameter", () => {
  const path = "/Repo/中文 #+/!'()*&path=%2F?~._-";
  const url = ideURL(path);
  assert.equal(url, "baocode://ide?path=/Repo/%E4%B8%AD%E6%96%87%20%23%2B/%21%27%28%29%2A%26path%3D%252F%3F~._-");
  assert.deepEqual([...new URL(url).searchParams], [["path", path]]);
  for (const invalid of ["../folder", remote, "", "/bad\0path"]) assert.throws(() => ideURL(invalid));
});
