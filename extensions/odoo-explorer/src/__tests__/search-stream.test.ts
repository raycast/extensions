import { describe, expect, it } from "vitest";
import { ModelSearchOutcome, ModelSearchSummary, runModelSearches } from "../lib/search-stream";
import { ModelConfig, OdooRecord } from "../lib/types";

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (error: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

const configA: ModelConfig = {
  model: "model.a",
  title: "Model A",
  titleField: "name",
  searchFields: ["name"],
  listFields: ["name"],
  orderBy: "id desc",
  filters: [{ key: "all", title: "All", domain: [] }],
  columns: [],
};
const configB: ModelConfig = { ...configA, model: "model.b", title: "Model B" };

describe("runModelSearches (PERF-02)", () => {
  it("delivers fast model results before a slow model resolves", async () => {
    const slow = deferred<OdooRecord[]>();
    const fast = deferred<OdooRecord[]>();
    const outcomes: ModelSearchOutcome[] = [];
    let settledSummary: ModelSearchSummary | undefined;

    const run = runModelSearches({
      configs: [configA, configB],
      search: (config) => (config.model === "model.a" ? slow.promise : fast.promise),
      onResult: (outcome) => outcomes.push(outcome),
      onSettled: (summary) => {
        settledSummary = summary;
      },
    });

    fast.resolve([{ id: 2, name: "B1" }]);
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(outcomes.map((outcome) => outcome.config.model)).toEqual(["model.b"]);
    expect(settledSummary).toBeUndefined();

    slow.resolve([{ id: 1, name: "A1" }]);
    await run;
    expect(outcomes.map((outcome) => outcome.config.model)).toEqual(["model.b", "model.a"]);
    expect(settledSummary).toEqual({ total: 2, failed: 0, firstError: undefined });
  });

  it("isolates failures and reports them in the summary", async () => {
    const outcomes: ModelSearchOutcome[] = [];
    let settledSummary: ModelSearchSummary | undefined;
    const failure = new Error("model b failed");

    await runModelSearches({
      configs: [configA, configB],
      search: async (config) => {
        if (config.model === "model.b") {
          throw failure;
        }
        return [{ id: 1, name: "A1" }];
      },
      onResult: (outcome) => outcomes.push(outcome),
      onSettled: (summary) => {
        settledSummary = summary;
      },
    });

    expect(outcomes.find((outcome) => outcome.config.model === "model.b")).toMatchObject({
      failed: true,
      records: [],
    });
    expect(settledSummary).toEqual({ total: 2, failed: 1, firstError: failure });
  });

  it("ignores responses from an aborted (outdated) search", async () => {
    const delayed = deferred<OdooRecord[]>();
    const outcomes: ModelSearchOutcome[] = [];
    let settled = false;
    const controller = new AbortController();

    const run = runModelSearches({
      configs: [configA],
      signal: controller.signal,
      search: () => delayed.promise,
      onResult: (outcome) => outcomes.push(outcome),
      onSettled: () => {
        settled = true;
      },
    });

    controller.abort();
    delayed.resolve([{ id: 1, name: "stale" }]);
    await run;

    expect(outcomes).toEqual([]);
    expect(settled).toBe(false);
  });
});
