import assert from "node:assert/strict";
import { test } from "node:test";

import { parseOperations } from "./operations";

// The shape list_operations returned for github + "create issue" on 2026-11-30.
const REPLY = [
  "github.api.issues.create  [write]  Create a new issue  needs owner: string, repo: string, title: unknown",
  "github.api.issues.createComment  [write]  Post a comment on an issue  needs owner: string, repo: string, issueNumber: number, body: string",
  "",
  "github.api.issues.create",
  "Create a new issue  [write]",
  "",
  "input {",
  "  owner: string",
  "  repo: string",
  "}",
].join("\n");

test("reads each action's path, risk and description", () => {
  const ops = parseOperations(REPLY);
  assert.deepEqual(
    ops.map((o) => [o.path, o.risk, o.description]),
    [
      ["github.api.issues.create", "write", "Create a new issue"],
      ["github.api.issues.createComment", "write", "Post a comment on an issue"],
    ],
  );
  assert.equal(ops[0].needs, "owner: string, repo: string, title: unknown");
});

test("attaches an action's input block when the reply has one", () => {
  const [create, comment] = parseOperations(REPLY);
  assert.match(create.input ?? "", /^input \{\n {2}owner: string/);
  assert.equal(comment.input, undefined);
});

test("ignores prose and blank text", () => {
  assert.deepEqual(parseOperations(""), []);
  assert.deepEqual(parseOperations("No actions match that search."), []);
});
