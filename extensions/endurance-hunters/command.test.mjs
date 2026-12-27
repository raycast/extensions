import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";

function render(distance, time) {
  const module = {};
  const element = (type, props) => ({ type, props });
  runInNewContext(readFileSync(new URL("./dist/calculate-pace.js", import.meta.url), "utf8"), {
    module,
    require(name) {
      if (name === "react/jsx-runtime") return { jsx: element, jsxs: element };
      assert.equal(name, "@raycast/api");
      return { Detail: "detail", ActionPanel: "actions", Action: { CopyToClipboard: "copy", OpenInBrowser: "open" } };
    },
  });
  return module.exports.default({ arguments: { distance, time } }).props;
}

test("the built command shows splits, offers copy first and opens only the fixed URL", () => {
  const { markdown, actions } = render("2.5", "12:30");
  assert.match(markdown, /# 5:00 \/ km/);
  assert.match(markdown, /\| 2.5 \| 12:30 \|/);
  const [copy, open] = actions.props.children;
  assert.equal(copy.type, "copy");
  assert.equal(copy.props.content, markdown);
  assert.equal(open.type, "open");
  assert.equal(open.props.url, "https://endurance-hunters.ru/en/tools");
});

test("invalid arguments show an error without links or actions", () => {
  const result = render("bad", "12:30");
  assert.match(result.markdown, /Check Your Inputs/);
  assert.equal(result.actions, undefined);
});
