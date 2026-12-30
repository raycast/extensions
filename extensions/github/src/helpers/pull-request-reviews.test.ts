import assert from "node:assert/strict";
import { resolve } from "node:path";
import { test } from "node:test";
import { pathToFileURL } from "node:url";

import type {
  PullRequestReviewerGroups,
  PullRequestReviewerGroupsInput,
  PullRequestReviewStatusInput,
  ReviewStatusPresentation,
} from "./pull-request-reviews";

type ReviewHelpersModule = {
  getPullRequestReviewStatus: (pullRequest: PullRequestReviewStatusInput) => ReviewStatusPresentation | null;
  getPullRequestReviewerGroups: (pullRequest: PullRequestReviewerGroupsInput) => PullRequestReviewerGroups;
};

async function loadReviewHelpers(): Promise<ReviewHelpersModule> {
  const moduleUrl = pathToFileURL(resolve("src/helpers/pull-request-reviews.ts")).href;
  return (await import(moduleUrl)) as ReviewHelpersModule;
}

test("surfaces changes requested with red XMarkCircle and groups reviewers cleanly (rally-tracks #1349 shape)", async () => {
  const { getPullRequestReviewStatus, getPullRequestReviewerGroups } = await loadReviewHelpers();

  const pullRequest = {
    author: { id: "U_matt", login: "matt" },
    reviewDecision: "CHANGES_REQUESTED" as const,
    reviewRequests: {
      totalCount: 1,
      nodes: [
        {
          requestedReviewer: {
            id: "U_jason",
            githubUsername: "inqueue",
            userName: "Jason Bryan",
            userAvatarURL: "https://example.com/jason.png",
          },
        },
      ],
    },
    latestOpinionatedReviews: {
      nodes: [
        {
          state: "CHANGES_REQUESTED" as const,
          author: {
            __typename: "User",
            id: "U_quentin",
            login: "pquentin",
            name: "Quentin Pradet",
            avatarUrl: "https://example.com/quentin.png",
          },
        },
      ],
    },
    latestReviews: {
      nodes: [
        {
          state: "COMMENTED" as const,
          author: {
            __typename: "Bot",
            id: "BOT_copilot",
            login: "copilot-pull-request-reviewer",
            avatarUrl: "https://example.com/copilot.png",
          },
        },
        {
          state: "CHANGES_REQUESTED" as const,
          author: {
            __typename: "User",
            id: "U_quentin",
            login: "pquentin",
            name: "Quentin Pradet",
            avatarUrl: "https://example.com/quentin.png",
          },
        },
      ],
    },
  };

  assert.deepEqual(getPullRequestReviewStatus(pullRequest), {
    icon: "XMarkCircle",
    color: "Red",
    text: "Changes Requested",
    tooltip: "Changes requested",
  });

  assert.deepEqual(getPullRequestReviewerGroups(pullRequest), {
    changesRequested: [
      {
        id: "U_quentin",
        name: "Quentin Pradet",
        login: "pquentin",
        avatarUrl: "https://example.com/quentin.png",
      },
    ],
    approved: [],
    commented: [],
    pending: [
      {
        id: "U_jason",
        name: "Jason Bryan",
        login: "inqueue",
        avatarUrl: "https://example.com/jason.png",
      },
    ],
  });
});

test("shows Commented status when a human reviewed with comments but did not approve", async () => {
  const { getPullRequestReviewStatus, getPullRequestReviewerGroups } = await loadReviewHelpers();

  const pullRequest = {
    author: { id: "U_author", login: "author" },
    reviewDecision: "REVIEW_REQUIRED" as const,
    reviewRequests: { totalCount: 0, nodes: [] },
    latestOpinionatedReviews: { nodes: [] },
    latestReviews: {
      nodes: [
        {
          state: "COMMENTED" as const,
          author: { __typename: "User", id: "U_alice", login: "alice", name: "Alice" },
        },
      ],
    },
  };

  assert.deepEqual(getPullRequestReviewStatus(pullRequest), {
    icon: "Message",
    color: "Blue",
    text: "Commented",
    tooltip: "Reviewed (commented)",
  });

  assert.deepEqual(getPullRequestReviewerGroups(pullRequest).commented, [
    { id: "U_alice", name: "Alice", login: "alice", avatarUrl: undefined },
  ]);
});

test("ignores non-blocking bot comments and PR author thread replies, but includes blocking bot reviews", async () => {
  const { getPullRequestReviewStatus, getPullRequestReviewerGroups } = await loadReviewHelpers();

  const botAndAuthorCommentsOnly = {
    author: { id: "U_author", login: "author" },
    reviewDecision: null,
    reviewRequests: { totalCount: 0, nodes: [] },
    latestOpinionatedReviews: { nodes: [] },
    latestReviews: {
      nodes: [
        {
          state: "COMMENTED" as const,
          author: { __typename: "Bot", id: "BOT_copilot", login: "copilot-pull-request-reviewer" },
        },
        {
          state: "COMMENTED" as const,
          author: { __typename: "User", id: "U_bot_suffix", login: "review-helper[bot]" },
        },
        {
          state: "COMMENTED" as const,
          author: { __typename: "User", id: "U_author", login: "author" },
        },
      ],
    },
  };

  assert.equal(getPullRequestReviewStatus(botAndAuthorCommentsOnly), null);
  assert.deepEqual(getPullRequestReviewerGroups(botAndAuthorCommentsOnly), {
    changesRequested: [],
    approved: [],
    commented: [],
    pending: [],
  });

  const blockingBot = {
    author: { id: "U_author", login: "author" },
    reviewDecision: null,
    reviewRequests: { totalCount: 0, nodes: [] },
    latestOpinionatedReviews: {
      nodes: [
        {
          state: "CHANGES_REQUESTED" as const,
          author: { __typename: "Bot", id: "BOT_gate", login: "policy-bot" },
        },
      ],
    },
    latestReviews: {
      nodes: [
        {
          state: "CHANGES_REQUESTED" as const,
          author: { __typename: "Bot", id: "BOT_gate", login: "policy-bot" },
        },
      ],
    },
  };

  assert.equal(getPullRequestReviewStatus(blockingBot)?.text, "Changes Requested");
  assert.equal(getPullRequestReviewerGroups(blockingBot).changesRequested.length, 1);
  assert.equal(getPullRequestReviewerGroups(blockingBot).changesRequested[0].login, "policy-bot");
});

test("falls back to actual reviews and reviewRequests when reviewDecision is null", async () => {
  const { getPullRequestReviewStatus } = await loadReviewHelpers();

  assert.equal(
    getPullRequestReviewStatus({
      author: { login: "author" },
      reviewDecision: null,
      latestOpinionatedReviews: {
        nodes: [{ state: "APPROVED", author: { __typename: "User", login: "alice" } }],
      },
      latestReviews: {
        nodes: [{ state: "APPROVED", author: { __typename: "User", login: "alice" } }],
      },
    })?.text,
    "Approved",
  );

  assert.equal(
    getPullRequestReviewStatus({
      author: { login: "author" },
      reviewDecision: null,
      reviewRequests: { totalCount: 2 },
      latestOpinionatedReviews: { nodes: [] },
      latestReviews: { nodes: [] },
    })?.text,
    "Review Required",
  );
});

test("keeps Review Required when partial approval does not satisfy branch protection", async () => {
  const { getPullRequestReviewStatus } = await loadReviewHelpers();

  const status = getPullRequestReviewStatus({
    author: { login: "author" },
    reviewDecision: "REVIEW_REQUIRED",
    reviewRequests: { totalCount: 1 },
    latestOpinionatedReviews: {
      nodes: [{ state: "APPROVED", author: { __typename: "User", login: "alice" } }],
    },
    latestReviews: {
      nodes: [{ state: "COMMENTED", author: { __typename: "User", login: "alice" } }],
    },
  });

  assert.equal(status?.text, "Review Required");
});

test("shows re-requested reviewer in Pending Review instead of duplicating in Changes Requested", async () => {
  const { getPullRequestReviewerGroups } = await loadReviewHelpers();

  const groups = getPullRequestReviewerGroups({
    author: { id: "U_author", login: "author" },
    reviewRequests: {
      nodes: [
        {
          requestedReviewer: {
            id: "U_quentin",
            githubUsername: "pquentin",
            userName: "Quentin Pradet",
            userAvatarURL: "https://example.com/quentin.png",
          },
        },
        {
          requestedReviewer: {
            id: "T_core",
            teamName: "core-team",
            teamAvatarURL: "https://example.com/team.png",
          },
        },
      ],
    },
    latestOpinionatedReviews: {
      nodes: [
        {
          state: "CHANGES_REQUESTED",
          author: { __typename: "User", id: "U_quentin", login: "pquentin", name: "Quentin Pradet" },
        },
        {
          state: "DISMISSED",
          author: { __typename: "User", id: "U_bob", login: "bob", name: "Bob" },
        },
      ],
    },
    latestReviews: {
      nodes: [
        {
          state: "COMMENTED",
          author: { __typename: "User", id: "U_quentin", login: "pquentin", name: "Quentin Pradet" },
        },
      ],
    },
  });

  assert.deepEqual(groups.changesRequested, []);
  assert.deepEqual(groups.approved, []);
  assert.deepEqual(groups.commented, []);
  assert.deepEqual(
    groups.pending.map((r) => r.id),
    ["U_quentin", "T_core"],
  );
});

test("keeps reviewer in Changes Requested even if they later replied with a COMMENTED review", async () => {
  const { getPullRequestReviewerGroups } = await loadReviewHelpers();

  const groups = getPullRequestReviewerGroups({
    author: { id: "U_author", login: "author" },
    reviewRequests: { nodes: [] },
    latestOpinionatedReviews: {
      nodes: [
        {
          state: "CHANGES_REQUESTED",
          author: { __typename: "User", id: "U_quentin", login: "pquentin", name: "Quentin Pradet" },
        },
      ],
    },
    latestReviews: {
      nodes: [
        {
          state: "COMMENTED",
          author: { __typename: "User", id: "U_quentin", login: "pquentin", name: "Quentin Pradet" },
        },
      ],
    },
  });

  assert.equal(groups.changesRequested.length, 1);
  assert.equal(groups.changesRequested[0].id, "U_quentin");
  assert.deepEqual(groups.commented, []);
});
