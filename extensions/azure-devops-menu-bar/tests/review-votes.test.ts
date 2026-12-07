import assert from "node:assert/strict";
import { test } from "node:test";
import { reviewBadges, reviewVotes, voteState } from "../src/review-votes.ts";

test("all Azure DevOps review votes have distinct icons and labels", () => {
  const states = [-10, -5, 0, 5, 10].map(voteState);
  assert.deepEqual(
    states.map(({ label }) => label),
    ["Rejected", "Waiting for Author", "No Vote", "Approved With Suggestions", "Approved"],
  );
  assert.equal(new Set(states.map(({ icon }) => icon)).size, states.length);
  assert.deepEqual(voteState(1), voteState(0));
});

test("PRs show each direct or group vote state once in a stable order", () => {
  assert.deepEqual(
    reviewVotes({
      assignments: [
        { key: "first-group", kind: "group", vote: 0, required: true },
        { key: "direct", kind: "direct", vote: 10, required: false },
        { key: "second-group", kind: "group", vote: -5, required: false },
        { key: "third-group", kind: "group", vote: 0, required: false },
      ],
    }),
    [-5, 0, 10].map(voteState),
  );
});

test("a required check failure appends one warning even on approved PRs", () => {
  const assignments = [{ key: "direct", kind: "direct" as const, vote: 10, required: true }];
  assert.deepEqual(reviewBadges({ assignments, requiredChecks: "failed" }), [
    voteState(10),
    { icon: "\u26A0\uFE0F", label: "Required checks failed" },
  ]);
  for (const requiredChecks of ["no-failures", "unavailable", undefined] as const) {
    assert.deepEqual(reviewBadges({ assignments, requiredChecks }), [voteState(10)]);
  }
});
