import assert from "node:assert/strict";
import { setTimeout } from "node:timers/promises";
import { describe, it } from "node:test";

import { loadModule } from "./helpers/loadModule.ts";

type Sprint = { id: string; name: string; state: string };
type SprintsModule = {
  getSprints(params: { fieldName: string; fieldValue: string }): Promise<Sprint[]>;
};

function loadSprints(getSprint: (id: string) => Promise<Sprint>, count: number) {
  const results = Array.from({ length: count }, (_, id) => ({ value: String(id), displayName: `Sprint ${id}` }));
  return loadModule<SprintsModule>("src/api/sprints.ts", {
    "./request": {
      request: async (path: string) =>
        path === "/jql/autocompletedata/suggestions" ? { results } : getSprint(path.split("/").pop() ?? ""),
    },
  });
}

describe("getSprints", () => {
  it("bounds concurrent sprint detail requests", async () => {
    let active = 0;
    let peak = 0;
    const sprints = loadSprints(async (id) => {
      active += 1;
      peak = Math.max(active, peak);
      await setTimeout(1);
      active -= 1;
      return { id, name: `Sprint ${id}`, state: "active" };
    }, 50);

    const result = await sprints.getSprints({ fieldName: "sprint", fieldValue: "sprint" });

    assert.equal(result.length, 50);
    assert.ok(peak <= 4, `peak concurrent sprint requests was ${peak}`);
  });

  it("skips sprints whose details fail to load instead of failing the whole list", async () => {
    const sprints = loadSprints(async (id) => {
      if (id === "1") throw new Error("Jira rate limit reached. Please wait a bit and try again.");
      return { id, name: `Sprint ${id}`, state: "active" };
    }, 3);

    const result = await sprints.getSprints({ fieldName: "sprint", fieldValue: "sprint" });

    assert.deepEqual(
      result.map((sprint) => sprint.id),
      ["0", "2"],
    );
  });
});
