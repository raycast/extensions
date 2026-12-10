import { z } from "zod";
import { segment, UserError } from "../config.ts";
import { ApiError, Azure, chunks, mapBounded, unavailable } from "./http.ts";

const legacy = z.object({ identityType: z.string(), identifier: z.string() });
const descriptor = z.union([z.string(), legacy]);
export const ref = z.object({
  id: z.string().optional(),
  descriptor: descriptor.optional(),
  subjectDescriptor: z.string().optional(),
  displayName: z.string().optional(),
  providerDisplayName: z.string().optional(),
});
const identity = ref.extend({
  id: z.string(),
  memberOf: z.array(descriptor).optional(),
  isContainer: z.boolean().optional(),
});
export type Identity = z.infer<typeof identity>;
export const normalizeId = (value: string) =>
  value
    .trim()
    .replace(/^\{(.*)\}$/u, "$1")
    .toLowerCase();

function wireDescriptor(value: z.infer<typeof descriptor>) {
  return typeof value === "string" ? value.trim() : `${value.identityType};${value.identifier}`;
}

export function identityKeys(subject: z.infer<typeof ref>) {
  return [
    subject.id && `id:${normalizeId(subject.id)}`,
    subject.subjectDescriptor && `graph:${subject.subjectDescriptor.trim()}`,
    subject.descriptor &&
      (() => {
        const key = wireDescriptor(subject.descriptor);
        return key.includes(";") ? `legacy:${key.toLowerCase()}` : `graph:${key}`;
      })(),
  ].filter((value): value is string => Boolean(value));
}

export async function currentUser(api: Azure) {
  const { data } = await api.get(
    "connection",
    "connectionData",
    z.object({ authenticatedUser: identity, authorizedUser: identity.optional() }),
    { preview: 1 },
  );
  const user = data.authenticatedUser;
  if (
    !/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/iu.test(normalizeId(user.id)) ||
    /^0{8}(?:-0{4}){3}-0{12}$/u.test(normalizeId(user.id))
  ) {
    throw new UserError("Azure DevOps did not identify an authenticated PAT user.");
  }
  return user;
}

export async function memberships(api: Azure, authenticated: Identity) {
  const resolve = (key: string, values: string[], direct = false) =>
    api.list("identity", "identities", identity, {
      route: "identity",
      query: { [key]: values.join(","), queryMembership: direct ? "Direct" : "None" },
    });
  const [resolved] = await resolve("identityIds", [authenticated.id], true);
  if (!resolved || normalizeId(resolved.id) !== normalizeId(authenticated.id)) {
    throw new UserError("The PAT identity could not be resolved. Check Identity (Read).");
  }
  const user = { ...authenticated, ...resolved };
  if (api.config.platform === "services" && !user.subjectDescriptor) {
    try {
      const { data } = await api.get(
        "graph",
        `graph/descriptors/${segment(user.id)}`,
        z.object({ value: z.string() }),
        {
          route: "identity",
          preview: 1,
        },
      );
      user.subjectDescriptor = data.value;
    } catch (error) {
      if (!unavailable(error)) throw error;
    }
  }
  if (api.config.platform === "services" && user.subjectDescriptor) {
    try {
      const graphParents = await walk(
        user.subjectDescriptor,
        (value) => value,
        async (batch) => {
          const edges = await mapBounded(batch, (child) =>
            api.list("graph", `graph/memberships/${segment(child)}`, z.object({ containerDescriptor: z.string() }), {
              route: "identity",
              preview: 1,
              query: { direction: "up", depth: 1 },
            }),
          );
          return edges.flat().map((edge) => edge.containerDescriptor);
        },
      );
      const groups = (
        await mapBounded(chunks(graphParents, 25), (batch) => resolve("subjectDescriptors", batch))
      ).flat();
      const keys = new Set(groups.flatMap(identityKeys));
      if (graphParents.every((value) => keys.has(`graph:${value}`))) return { user, groups };
      // Legacy identity traversal can resolve aliases not returned by Graph.
    } catch (error) {
      if (!unavailable(error)) throw error;
    }
  }
  if (!resolved.memberOf) {
    throw new UserError("Azure DevOps did not expose group memberships for the PAT identity.");
  }
  const groups = new Map<string, Identity>();
  await walk(
    "",
    (value) => value.toLowerCase(),
    async (batch) => {
      if (batch[0] === "") return resolved.memberOf!.map(wireDescriptor);
      const entries = await resolve("descriptors", batch, true);
      const returned = new Map(
        entries.flatMap((entry) =>
          entry.descriptor ? [[wireDescriptor(entry.descriptor).toLowerCase(), entry] as const] : [],
        ),
      );
      return batch.flatMap((key) => {
        const group = returned.get(key.toLowerCase());
        if (!group?.memberOf) throw new UserError("A nested reviewer group could not be resolved.");
        if (normalizeId(group.id) !== normalizeId(user.id)) groups.set(normalizeId(group.id), group);
        return group.memberOf.map(wireDescriptor);
      });
    },
  );
  return { user, groups: [...groups.values()] };
}

export async function walk(
  seed: string,
  key: (value: string) => string,
  parents: (values: string[]) => Promise<string[]>,
) {
  const seen = new Set([key(seed)]);
  const queue = [seed];
  const found: string[] = [];
  for (let index = 0; index < queue.length;) {
    const batch = queue.slice(index, index + 20);
    index += batch.length;
    for (const parent of await parents(batch)) {
      if (seen.has(key(parent))) continue;
      if (found.length === 4_000) throw new UserError("The membership traversal exceeded its safety limit.");
      seen.add(key(parent));
      found.push(parent);
      queue.push(parent);
    }
  }
  return found;
}

export interface Memberships {
  user: Identity;
  groups: Identity[];
}

const reviewer = ref.extend({
  vote: z.number().optional(),
  isRequired: z.boolean().optional(),
  isContainer: z.boolean().optional(),
});
const repository = z.object({
  id: z.string(),
  name: z.string(),
  project: z.object({ id: z.guid(), name: z.string().optional() }).nullish().catch(undefined),
});

export async function repositoryInventory(api: Azure) {
  const projects = await mapBounded([api.config.project, ...api.config.prOnlyProjects], async (project) => {
    try {
      const entries = await api.list("git", "git/repositories", repository, { project, paging: "token" });
      return {
        repositories: entries.map((entry) => ({
          id: normalizeId(entry.id),
          name: entry.name,
          project: entry.project?.name ?? project,
        })),
        notes: [],
      };
    } catch (error) {
      if (!(error instanceof ApiError) || ![403, 404].includes(error.status)) throw error;
      return {
        repositories: [],
        notes: [`Repositories in "${project}" are unavailable (HTTP ${error.status}). Check its name and access.`],
      };
    }
  });
  return {
    repositories: [
      ...new Map(projects.flatMap((project) => project.repositories).map((repo) => [repo.id, repo])).values(),
    ].sort((a, b) => a.name.localeCompare(b.name) || a.project.localeCompare(b.project) || a.id.localeCompare(b.id)),
    notes: projects.flatMap((project) => project.notes),
  };
}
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
      if (keys.some((key) => userKeys.has(key))) {
        assignments.push({
          key: normalizeId(membership.user.id),
          kind: "direct",
          required: reviewer.isRequired === true,
          vote: reviewer.vote ?? 0,
        });
      } else {
        const group = keys.map((key) => groups.get(key)).find(Boolean);
        if (group) {
          assignments.push({
            key: normalizeId(group.id),
            kind: "group",
            required: reviewer.isRequired === true,
            vote: reviewer.vote ?? 0,
            name: reviewer.displayName ?? group.displayName ?? group.providerDisplayName,
          });
        }
      }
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
