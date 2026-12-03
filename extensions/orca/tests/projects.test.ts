import assert from "node:assert/strict";
import { test } from "node:test";

import { readFileSync } from "node:fs";

import {
  deriveBrowserUrl,
  parseProjects,
  primaryWorktreeOf,
} from "../src/projects.ts";

function fixture(name: string): unknown {
  return JSON.parse(readFileSync(`tests/fixtures/${name}.json`, "utf8")).result;
}

const projects = parseProjects(
  fixture("project-list"),
  fixture("project-setups"),
  fixture("worktree-list"),
);
const byName = (name: string) =>
  projects.find((item) => item.displayName === name);

test("projects come out sorted by name", () => {
  assert.deepEqual(
    projects.map((item) => item.displayName),
    ["api", "checkout", "notes", "scratch"],
  );
});

test("a GitHub project has its slug, its browser address and its folder", () => {
  const checkout = byName("checkout");

  assert.equal(checkout?.repoSlug, "acme/checkout");
  assert.equal(checkout?.remoteUrl, "https://github.com/acme/checkout");
  assert.equal(checkout?.localPath, "/Users/you/code/checkout");
  assert.equal(checkout?.kind, "git");
});

test("a project on another host gets its address from the git remote", () => {
  assert.equal(byName("api")?.remoteUrl, "https://gitlab.example.com/team/api");
});

test("a project with no remote has nothing to open in a browser", () => {
  assert.equal(byName("scratch")?.remoteUrl, null);
  assert.equal(byName("scratch")?.repoSlug, null);
});

test("worktrees list the main checkout first, then the pinned ones, and leave out archived ones", () => {
  const checkout = byName("checkout");

  assert.deepEqual(
    checkout?.activeWorktrees.map((item) => [item.displayName, item.branch]),
    [
      ["main", "main"],
      ["vat-fix", "fix/vat"],
    ],
  );
});

test("a project with no worktree lists none", () => {
  assert.deepEqual(byName("api")?.activeWorktrees, []);
});

test("a folder project has no branch and cannot be focused from the CLI", () => {
  const notes = byName("notes");

  assert.equal(notes?.kind, "folder");
  assert.equal(notes?.activeWorktrees[0].branch, null);
  assert.equal(notes && primaryWorktreeOf(notes), null);
});

test("a git project is focused through its first worktree, if it has one", () => {
  const checkout = byName("checkout");
  const api = byName("api");

  assert.equal(checkout && primaryWorktreeOf(checkout)?.displayName, "main");
  assert.equal(api && primaryWorktreeOf(api), null);
});

test("anything but a list of projects reads as no projects", () => {
  assert.deepEqual(parseProjects(undefined, undefined, undefined), []);
  assert.deepEqual(
    parseProjects({ projects: [{ displayName: "No id" }] }, {}, {}),
    [],
  );
});

test("browser addresses: provider first, then https remotes, then scp-style ones", () => {
  assert.equal(
    deriveBrowserUrl({ provider: "github", owner: "o", repo: "r" }, {}),
    "https://github.com/o/r",
  );
  assert.equal(
    deriveBrowserUrl({}, { remoteUrl: "https://example.com/o/r.git" }),
    "https://example.com/o/r",
  );
  assert.equal(
    deriveBrowserUrl({}, { remoteUrl: "git@example.com:o/r.git" }),
    "https://example.com/o/r",
  );
  assert.equal(
    deriveBrowserUrl({}, { remoteUrl: "/local/bare/repo.git" }),
    null,
  );
  assert.equal(deriveBrowserUrl({}, {}), null);
});

test("credentials in an https remote never reach the browser URL", () => {
  assert.equal(
    deriveBrowserUrl(
      {},
      { remoteUrl: "https://user:token123@example.com/o/r.git" },
    ),
    "https://example.com/o/r",
  );
});
