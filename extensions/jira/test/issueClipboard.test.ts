import assert from "node:assert/strict";
import { it } from "node:test";
import { loadModule } from "./helpers/loadModule.ts";

const { getIssueClipboardText } = loadModule<{
  getIssueClipboardText(issue: {
    key: string;
    fields: { summary: string };
    renderedFields: { description: string | null };
  }): string;
}>("src/helpers/issues.ts", {
  "@raycast/api": {},
  "@raycast/utils": {},
  "../api/issues": { StatusCategoryKey: {} },
  "../helpers/string": {},
  "./customFields": { CustomFieldSchema: {} },
});

function copy(description: string | null) {
  return getIssueClipboardText({ key: "APP-12", fields: { summary: "Fix import" }, renderedFields: { description } });
}

it("copies the issue heading and Markdown without inline image data", () => {
  const content = copy('<p>See <a href="https://example.org">details</a></p><img src="data:image/png;base64,AAAA">');
  assert.match(content, /^APP-12 Fix import\n\nSee \[details\]\(https:\/\/example.org\)/);
  assert.doesNotMatch(content, /base64/);
});

it("copies just the issue heading for a missing or empty description", () => {
  for (const value of [null, "", "<p></p>"]) assert.equal(copy(value), "APP-12 Fix import");
});
