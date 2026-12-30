import { z } from "zod";
import { segment } from "../config.ts";
import { ApiError, Azure, mapBounded, unavailable } from "./http.ts";
import { identityKeys, normalizeId, ref, type Memberships } from "./identity.ts";
import { repository } from "./repositories.ts";

const reviewer = ref.extend({
  vote: z.number().optional(),
  isRequired: z.boolean().optional(),
  isContainer: z.boolean().optional(),
});
export const pullRequest = z.object({
  pullRequestId: z.number().int(),
  title: z.string(),
  status: z.string(),
  repository,
  sourceRefName: z.string().optional(),
  targetRefName: z.string().optional(),
  creationDate: z.string(),
  createdBy: ref.optional(),
  isDraft: z.boolean().optional(),
  reviewers: z.array(reviewer),
});

export interface Assignment {
  key: string;
  kind: "direct" | "group";
  required: boolean;
  name?: string;
  vote: number;
}

export interface Review {
  key: string;
  title: string;
  repository: string;
  repositoryId: string;
  source: string;
  target: string;
  author: string;
  date: string;
  draft: boolean;
  assignments: Assignment[];
  approvalVotes?: number[];
  url: string;
  policyTarget?: { projectId: string; pullRequestId: number };
  requiredChecks?: "failed" | "no-failures" | "unavailable";
}

export interface ReviewVisibility {
  includeDrafts?: boolean;
  includeApproved?: boolean;
  hideFailedChecks?: boolean;
}

export function groupReviewsByRepository(reviews: readonly Review[], favorites: readonly string[] = []) {
  const repositories = new Map<string, { id: string; name: string; reviews: Review[] }>();
  for (const pr of reviews) {
    const id = normalizeId(pr.repositoryId);
    const group = repositories.get(id);
    if (group) group.reviews.push(pr);
    else repositories.set(id, { id, name: pr.repository, reviews: [pr] });
  }
  const favoriteIds = new Set(favorites.map(normalizeId));
  return [...repositories.values()].sort(
    (a, b) =>
      Number(favoriteIds.has(b.id)) - Number(favoriteIds.has(a.id)) ||
      a.name.localeCompare(b.name) ||
      a.id.localeCompare(b.id),
  );
}

const personallyApproved = (assignment: Assignment) => assignment.kind === "direct" && assignment.vote >= 5;
export const needsReview = (pr: Review) => !pr.assignments.some(personallyApproved);

export function matchesReviewVisibility(
  pr: Review,
  { includeDrafts, includeApproved = true, hideFailedChecks }: ReviewVisibility = {},
) {
  return (
    (includeDrafts || !pr.draft) &&
    (includeApproved || needsReview(pr)) &&
    (!hideFailedChecks || pr.requiredChecks !== "failed")
  );
}

const policyEvaluation = z.object({
  status: z.string(),
  configuration: z.object({
    isBlocking: z.boolean(),
    isEnabled: z.boolean(),
    isDeleted: z.boolean().optional(),
  }),
});

export const requiredChecksUnavailable = "Required PR checks could not be read for some pull requests.";

export async function withRequiredChecks(api: Azure, reviews: readonly Review[], signal: AbortSignal) {
  let rateLimited = false;
  return mapBounded(reviews, async (pr): Promise<Review> => {
    if (!pr.policyTarget || signal.aborted || rateLimited) return { ...pr, requiredChecks: "unavailable" };
    const { projectId, pullRequestId } = pr.policyTarget;
    try {
      const policies = await api.list("policy", "policy/evaluations", policyEvaluation, {
        project: projectId,
        preview: 1,
        query: { artifactId: `vstfs:///CodeReview/CodeReviewId/${projectId}/${pullRequestId}` },
      });
      const failed = policies.some(
        ({ status, configuration }) =>
          configuration.isBlocking &&
          configuration.isEnabled &&
          !configuration.isDeleted &&
          ["rejected", "broken"].includes(status.toLowerCase()),
      );
      return { ...pr, requiredChecks: failed ? "failed" : "no-failures" };
    } catch (error) {
      if (!(error instanceof ApiError)) throw error;
      if (error.status === 429) rateLimited = true;
      return { ...pr, requiredChecks: "unavailable" };
    }
  });
}

export function matchReviews(candidates: z.infer<typeof pullRequest>[], membership: Memberships, projectRoot: string) {
  const userKeys = new Set(identityKeys(membership.user));
  const groups = new Map(membership.groups.flatMap((group) => identityKeys(group).map((key) => [key, group] as const)));
  const output = new Map<string, Review>();
  for (const pr of candidates) {
    if (pr.status.toLowerCase() !== "active") continue;
    const assignments: Assignment[] = [];
    for (const reviewer of pr.reviewers) {
      const keys = identityKeys(reviewer);
      const direct = keys.some((key) => userKeys.has(key));
      const target = direct ? membership.user : keys.map((key) => groups.get(key)).find(Boolean);
      if (!target) continue;
      assignments.push({
        key: normalizeId(target.id),
        kind: direct ? "direct" : "group",
        required: reviewer.isRequired === true,
        vote: reviewer.vote ?? 0,
        ...(!direct && { name: reviewer.displayName ?? target.displayName ?? target.providerDisplayName }),
      });
    }
    if (!assignments.length) continue;
    const key = `${normalizeId(pr.repository.id)}:${pr.pullRequestId}`;
    const previous = output.get(key);
    const projectId = pr.repository.project?.id;
    const policyTarget = projectId ? { projectId, pullRequestId: pr.pullRequestId } : previous?.policyTarget;
    const unique = new Map<string, Assignment>();
    for (const entry of [...(previous?.assignments ?? []), ...assignments]) {
      const assignmentKey = `${entry.kind}:${entry.key}`;
      const existing = unique.get(assignmentKey);
      // The reviewer-specific and project queries can return different votes for the same PR.
      if (!existing || !personallyApproved(existing) || personallyApproved(entry)) unique.set(assignmentKey, entry);
    }
    output.set(key, {
      key,
      title: `#${pr.pullRequestId} ${pr.title}`,
      repository: pr.repository.name,
      repositoryId: pr.repository.id,
      source: pr.sourceRefName ?? "",
      target: pr.targetRefName ?? "",
      author: pr.createdBy?.displayName ?? "",
      date: pr.creationDate,
      draft: pr.isDraft ?? false,
      assignments: [...unique.values()],
      approvalVotes: pr.reviewers.flatMap(({ vote, isContainer }) =>
        !isContainer && vote !== undefined && vote >= 5 ? [vote] : [],
      ),
      url: `${projectRoot}/_git/${segment(pr.repository.id)}/pullrequest/${pr.pullRequestId}`,
      ...(policyTarget && { policyTarget }),
    });
  }
  return [...output.values()].sort((a, b) => Date.parse(b.date) - Date.parse(a.date));
}

export async function reviews(api: Azure, membership: Memberships, extraProject?: string) {
  if (extraProject && !membership.groups.length) return [];
  const project = extraProject ?? true;
  const projectRoot = extraProject ? `${api.config.hosts.core}/${segment(extraProject)}` : api.config.projectRoot;
  const fetchPRs = (path: string, direct = false) =>
    api.list("git", path, pullRequest, {
      project,
      paging: "offset",
      query: {
        "searchCriteria.status": "active",
        "searchCriteria.reviewerId": direct ? membership.user.id : undefined,
      },
    });
  const path = "git/pullrequests";
  let candidates: z.infer<typeof pullRequest>[];
  const projectUnsupported = (error: unknown) =>
    error instanceof ApiError && (unavailable(error) || error.status === 400) && ![401, 403].includes(error.status);
  try {
    if (extraProject) {
      candidates = await fetchPRs(path);
    } else {
      let direct: z.infer<typeof pullRequest>[] | undefined;
      try {
        direct = await fetchPRs(path, true);
      } catch (error) {
        if (!projectUnsupported(error)) throw error;
      }
      candidates = !direct || membership.groups.length ? [...(direct ?? []), ...(await fetchPRs(path))] : direct;
    }
  } catch (error) {
    if (!projectUnsupported(error)) throw error;
    const repositories = await api.list("git", "git/repositories", repository, { project });
    candidates = (
      await mapBounded(repositories, (repo) => fetchPRs(`git/repositories/${segment(repo.id)}/pullrequests`))
    ).flat();
  }
  const matched = matchReviews(candidates, membership, projectRoot);
  return extraProject
    ? matched.filter((pr) => pr.assignments.some((assignment) => assignment.kind === "group"))
    : matched;
}
