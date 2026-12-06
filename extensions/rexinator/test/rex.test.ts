import assert from "node:assert/strict";
import { test } from "node:test";
import { findProjectSession, findRexProject, parseProjects, parseSessions } from "../src/lib/rex";

const ACTIONS = JSON.stringify({
  actions: [
    { name: "dex", kind: "lua", title: "Open dex", category: "Projects", source: "init.lua:19" },
    { name: "dex_playground", kind: "lua", title: "Open dex-playground", category: "Projects" },
    { name: "hooter", kind: "lua", title: "Open hooter", category: "Projects" },
    { name: "ho", kind: "lua", title: "Open HO", category: "Projects" },
    { name: "deploy", kind: "lua", title: "Deploy", category: "Ops" },
    { name: "com.superlogical.terminal.clear", title: "Clear Terminal" },
  ],
});

test("parseProjects keeps only the Projects category and strips the Open prefix", () => {
  const projects = parseProjects(ACTIONS);
  assert.deepEqual(
    projects.map((p) => [p.name, p.displayName]),
    [
      ["dex", "dex"],
      ["dex_playground", "dex-playground"],
      ["hooter", "hooter"],
      ["ho", "HO"],
    ],
  );
});

test("parseSessions reads ids and labels", () => {
  const sessions = parseSessions(
    JSON.stringify({ sessions: [{ session_id: "session:1", label: "dex" }, { label: "orphan" }] }),
  );
  assert.deepEqual(sessions, [{ id: "session:1", label: "dex" }]);
});

test("findProjectSession matches the session label to the action name exactly", () => {
  const projects = parseProjects(ACTIONS);
  const sessions = [
    { id: "session:1", label: "dex_playground" },
    { id: "session:2", label: "calm-delta" },
  ];
  assert.equal(findProjectSession(projects[1], sessions)?.id, "session:1");
  assert.equal(findProjectSession(projects[0], sessions), undefined);
});

test("findRexProject: exact beats prefix, ambiguous prefix gives nothing", () => {
  const projects = parseProjects(ACTIONS);
  assert.equal(findRexProject(projects, "dex")?.name, "dex");
  assert.equal(findRexProject(projects, "ho")?.name, "ho");
  assert.equal(findRexProject(projects, "HO")?.name, "ho");
  assert.equal(findRexProject(projects, "de"), undefined);
  assert.equal(findRexProject(projects, "hoo")?.name, "hooter");
  assert.equal(findRexProject(projects, ""), undefined);
});

test("findRexProject treats - and _ alike and falls back to a unique substring", () => {
  const projects = parseProjects(ACTIONS);
  assert.equal(findRexProject(projects, "dex-play")?.name, "dex_playground");
  assert.equal(findRexProject(projects, "dex_playground")?.name, "dex_playground");
  assert.equal(findRexProject(projects, "playground")?.name, "dex_playground");
});
