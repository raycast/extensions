import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { loadModule } from "./helpers/loadModule.ts";

const { withProjectFilter } = loadModule<{
  withProjectFilter: (jql: string, projectKey: string | undefined) => string;
}>("src/helpers/jql.ts", {});

describe("project filter", () => {
  it("quotes the project key, because it can be a reserved JQL word", () => {
    assert.equal(withProjectFilter("assignee = currentUser()", "SET"), 'assignee = currentUser() AND project = "SET"');
    assert.equal(
      withProjectFilter("sprint in openSprints() ORDER BY updated DESC", "SET"),
      'sprint in openSprints() AND project = "SET" ORDER BY updated DESC',
    );
  });

  it("leaves the JQL unchanged without a valid project key", () => {
    for (const key of [undefined, "", 'A" OR 1=1']) {
      assert.equal(withProjectFilter("assignee = currentUser()", key), "assignee = currentUser()");
    }
  });
});
