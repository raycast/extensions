import type { PullRequestReviewDecision, PullRequestReviewState } from "../generated/graphql";

export type ReviewStatusPresentation = {
  icon: "CheckCircle" | "XMarkCircle" | "Message" | "Eye";
  color: "Green" | "Red" | "Blue" | "Yellow";
  text: "Approved" | "Changes Requested" | "Commented" | "Review Required";
  tooltip: "Approved" | "Changes requested" | "Reviewed (commented)" | "Review required";
};

export type ReviewActorLike = {
  __typename?: string | null;
  id?: string | null;
  login?: string | null;
  name?: string | null;
  avatarUrl?: string | null;
};

export type ReviewNodeLike = {
  state: PullRequestReviewState | `${PullRequestReviewState}`;
  author?: ReviewActorLike | null;
};

export type PullRequestReviewStatusInput = {
  author?: { id?: string | null; login?: string | null } | null;
  reviewDecision?: PullRequestReviewDecision | `${PullRequestReviewDecision}` | null;
  reviewRequests?: { totalCount?: number | null } | null;
  latestOpinionatedReviews?: { nodes?: Array<ReviewNodeLike | null> | null } | null;
  latestReviews?: { nodes?: Array<ReviewNodeLike | null> | null } | null;
};

export type RequestedReviewerLike =
  | { id: string; teamName?: string | null; teamAvatarURL?: string | null }
  | { id: string; githubUsername?: string | null; userName?: string | null; userAvatarURL?: string | null }
  | { id: string; githubUsername?: string | null; userAvatarURL?: string | null }
  | Record<string, never>;

export type PullRequestReviewerGroupsInput = {
  author?: { id?: string | null; login?: string | null } | null;
  reviewRequests?: {
    nodes?: Array<{ requestedReviewer?: RequestedReviewerLike | null } | null> | null;
  } | null;
  latestOpinionatedReviews?: { nodes?: Array<ReviewNodeLike | null> | null } | null;
  latestReviews?: { nodes?: Array<ReviewNodeLike | null> | null } | null;
};

export type ReviewerIdentity = {
  id: string;
  name?: string | null;
  login?: string | null;
  avatarUrl?: string | null;
};

export type PullRequestReviewerGroups = {
  changesRequested: ReviewerIdentity[];
  approved: ReviewerIdentity[];
  commented: ReviewerIdentity[];
  pending: ReviewerIdentity[];
};

const REVIEW_STATUS_PRESENTATIONS = {
  CHANGES_REQUESTED: {
    icon: "XMarkCircle",
    color: "Red",
    text: "Changes Requested",
    tooltip: "Changes requested",
  },
  APPROVED: {
    icon: "CheckCircle",
    color: "Green",
    text: "Approved",
    tooltip: "Approved",
  },
  COMMENTED: {
    icon: "Message",
    color: "Blue",
    text: "Commented",
    tooltip: "Reviewed (commented)",
  },
  REVIEW_REQUIRED: {
    icon: "Eye",
    color: "Yellow",
    text: "Review Required",
    tooltip: "Review required",
  },
} as const satisfies Record<string, ReviewStatusPresentation>;

export function isBotActor(actor?: ReviewActorLike | null): boolean {
  if (!actor) {
    return false;
  }

  return actor.__typename === "Bot" || Boolean(actor.login?.toLowerCase().endsWith("[bot]"));
}

function normalizeLogin(login?: string | null): string | null {
  return login ? login.toLowerCase() : null;
}

function isSameAuthor(
  a?: { id?: string | null; login?: string | null } | null,
  b?: { id?: string | null; login?: string | null } | null,
): boolean {
  if (!a || !b) {
    return false;
  }

  if (a.id && b.id && a.id === b.id) {
    return true;
  }

  const loginA = normalizeLogin(a.login);
  const loginB = normalizeLogin(b.login);
  return Boolean(loginA && loginB && loginA === loginB);
}

export function getPullRequestReviewStatus(pullRequest: PullRequestReviewStatusInput): ReviewStatusPresentation | null {
  if (pullRequest.reviewDecision === "CHANGES_REQUESTED") {
    return REVIEW_STATUS_PRESENTATIONS.CHANGES_REQUESTED;
  }

  if (pullRequest.reviewDecision === "APPROVED") {
    return REVIEW_STATUS_PRESENTATIONS.APPROVED;
  }

  const opinionatedReviews = (pullRequest.latestOpinionatedReviews?.nodes ?? []).filter(
    (review): review is ReviewNodeLike => review != null,
  );

  let hasChangesRequested = false;
  let hasApproved = false;
  const opinionatedIds = new Set<string>();
  const opinionatedLogins = new Set<string>();

  for (const review of opinionatedReviews) {
    if (review.state === "CHANGES_REQUESTED") {
      hasChangesRequested = true;
    } else if (review.state === "APPROVED") {
      hasApproved = true;
    } else {
      continue;
    }

    if (review.author?.id) {
      opinionatedIds.add(review.author.id);
    }
    const login = normalizeLogin(review.author?.login);
    if (login) {
      opinionatedLogins.add(login);
    }
  }

  if (hasChangesRequested) {
    return REVIEW_STATUS_PRESENTATIONS.CHANGES_REQUESTED;
  }

  if (pullRequest.reviewDecision == null && hasApproved) {
    return REVIEW_STATUS_PRESENTATIONS.APPROVED;
  }

  const latestReviews = (pullRequest.latestReviews?.nodes ?? []).filter(
    (review): review is ReviewNodeLike => review != null,
  );

  const hasCommented = latestReviews.some((review) => {
    if (review.state !== "COMMENTED" || !review.author) {
      return false;
    }

    if (isSameAuthor(review.author, pullRequest.author) || isBotActor(review.author)) {
      return false;
    }

    if (review.author.id && opinionatedIds.has(review.author.id)) {
      return false;
    }

    const login = normalizeLogin(review.author.login);
    if (login && opinionatedLogins.has(login)) {
      return false;
    }

    return true;
  });

  if (hasCommented) {
    return REVIEW_STATUS_PRESENTATIONS.COMMENTED;
  }

  if (pullRequest.reviewDecision === "REVIEW_REQUIRED" || (pullRequest.reviewRequests?.totalCount ?? 0) > 0) {
    return REVIEW_STATUS_PRESENTATIONS.REVIEW_REQUIRED;
  }

  return null;
}

export function getPullRequestReviewerGroups(pullRequest: PullRequestReviewerGroupsInput): PullRequestReviewerGroups {
  const changesRequested: ReviewerIdentity[] = [];
  const approved: ReviewerIdentity[] = [];
  const commented: ReviewerIdentity[] = [];
  const pending: ReviewerIdentity[] = [];

  const seenIds = new Set<string>();
  const seenLogins = new Set<string>();

  const hasSeen = (actor?: { id?: string | null; login?: string | null } | null): boolean => {
    if (!actor) {
      return false;
    }
    if (actor.id && seenIds.has(actor.id)) {
      return true;
    }
    const login = normalizeLogin(actor.login);
    return Boolean(login && seenLogins.has(login));
  };

  const markSeen = (actor?: { id?: string | null; login?: string | null } | null) => {
    if (!actor) {
      return;
    }
    if (actor.id) {
      seenIds.add(actor.id);
    }
    const login = normalizeLogin(actor.login);
    if (login) {
      seenLogins.add(login);
    }
  };

  for (const request of pullRequest.reviewRequests?.nodes ?? []) {
    const reviewer = request?.requestedReviewer;
    if (!reviewer || !("id" in reviewer) || !reviewer.id) {
      continue;
    }

    let name: string | null | undefined;
    if ("userName" in reviewer) {
      name = reviewer.userName;
    }
    if ("teamName" in reviewer) {
      name = reviewer.teamName;
    }

    let login: string | null | undefined;
    if ("githubUsername" in reviewer) {
      login = reviewer.githubUsername;
    }

    let avatarUrl: string | null | undefined;
    if ("userAvatarURL" in reviewer) {
      avatarUrl = reviewer.userAvatarURL;
    }
    if ("teamAvatarURL" in reviewer) {
      avatarUrl = reviewer.teamAvatarURL;
    }

    const identity: ReviewerIdentity = { id: reviewer.id, name, login, avatarUrl };
    if (hasSeen(identity)) {
      continue;
    }

    markSeen(identity);
    pending.push(identity);
  }

  let unknownReviewCount = 0;

  for (const review of pullRequest.latestOpinionatedReviews?.nodes ?? []) {
    if (!review || (review.state !== "CHANGES_REQUESTED" && review.state !== "APPROVED")) {
      continue;
    }

    if (hasSeen(review.author)) {
      continue;
    }

    markSeen(review.author);

    const identity: ReviewerIdentity = {
      id: review.author?.id ?? review.author?.login ?? `unknown-reviewer-${++unknownReviewCount}`,
      name: review.author?.name,
      login: review.author?.login,
      avatarUrl: review.author?.avatarUrl,
    };

    if (review.state === "CHANGES_REQUESTED") {
      changesRequested.push(identity);
    } else {
      approved.push(identity);
    }
  }

  for (const review of pullRequest.latestReviews?.nodes ?? []) {
    if (!review || review.state !== "COMMENTED" || !review.author) {
      continue;
    }

    if (isSameAuthor(review.author, pullRequest.author) || isBotActor(review.author) || hasSeen(review.author)) {
      continue;
    }

    markSeen(review.author);
    commented.push({
      id: review.author.id ?? review.author.login ?? `unknown-commenter-${++unknownReviewCount}`,
      name: review.author.name,
      login: review.author.login,
      avatarUrl: review.author.avatarUrl,
    });
  }

  return {
    changesRequested,
    approved,
    commented,
    pending,
  };
}
