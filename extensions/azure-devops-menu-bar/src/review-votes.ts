import type { Review } from "./azure/reviews.ts";

const noVote = { icon: "\u26AA", label: "No Vote" };
const votes = new Map([
  [-10, { icon: "\u274C", label: "Rejected" }],
  [-5, { icon: "\u23F3", label: "Waiting for Author" }],
  [0, noVote],
  [5, { icon: "\u2611\uFE0F", label: "Approved With Suggestions" }],
  [10, { icon: "\u2705", label: "Approved" }],
]);

export const voteState = (vote: number) => votes.get(vote) ?? noVote;

export function reviewVotes(pr: Pick<Review, "assignments" | "approvalVotes">) {
  const present = new Set(pr.assignments.filter(({ vote }) => vote < 5).map(({ vote }) => voteState(vote)));
  const approvals = pr.approvalVotes ?? pr.assignments.filter(({ vote }) => vote >= 5).map(({ vote }) => vote);
  return [
    ...[...votes.values()].filter((vote) => present.has(vote)),
    ...approvals.map((vote) => ({ ...voteState(vote), icon: "\u2705" })),
  ];
}

const failedChecks = { icon: "\u26A0\uFE0F", label: "Required checks failed" };
export const newReviewBadge = { icon: "\u{1F195}", label: "New pull request" };

export function reviewBadges(pr: Pick<Review, "assignments" | "approvalVotes" | "requiredChecks">, isNew = false) {
  const badges = reviewVotes(pr);
  if (isNew) badges.unshift(newReviewBadge);
  if (pr.requiredChecks === "failed") badges.push(failedChecks);
  return badges;
}
