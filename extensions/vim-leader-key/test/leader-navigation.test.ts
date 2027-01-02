import test from "node:test";
import assert from "node:assert/strict";
import {
  resolveSequence,
  getVisibleSearchText,
} from "../src/leader-navigation.ts";
import type { ActionOrGroup } from "../src/types.ts";

const app = {
  id: "editor",
  key: "i",
  type: "application",
  value: "Neovide",
} as const;
const group: ActionOrGroup = {
  id: "apps",
  key: "s",
  type: "group",
  actions: [app],
};

test("batched and separate key changes select the same action and browser path", () => {
  const first = resolveSequence([group], [], "s");
  assert.deepEqual(first, { item: group, path: ["apps"] });
  const separate = resolveSequence(group.actions, first.path, "i");
  assert.deepEqual(resolveSequence([group], [], "si"), separate);
  assert.deepEqual(
    resolveSequence([group], ["parent"], getVisibleSearchText("•si"))?.path,
    ["parent", "apps", "editor"],
  );
});

test("unknown and extra keys do not execute a partial match", () => {
  for (const keys of ["", "x", "sx", "six"])
    assert.equal(resolveSequence([group], [], keys), undefined);
});
