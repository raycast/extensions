import assert from "node:assert/strict";
import { test } from "node:test";
import { z } from "zod";
import { ApiError, Azure, mapBounded } from "../src/azure/http.ts";
import { classicReleases, classify, pipelines, runRequests, type PipelineRow } from "../src/azure/pipelines.ts";
import {
  currentUser,
  groupReviewsByRepository,
  identityKeys,
  matchesReviewVisibility,
  matchReviews,
  memberships,
  reviews,
} from "../src/azure/reviews.ts";
import { configure, type Prefs } from "../src/config.ts";

export const prefs: Prefs = {
  platform: "services",
  organization: "sample",
  project: "Project Atlas",
  pat: "unit-test-only-not-a-real-token",
};
export const guid = "ec29f62a-190a-413f-b50d-291906fb6aa0";
export const group1 = "163b601d-f96c-4e7a-a813-b331ce3d31aa";
export const group2 = "57db886f-3f41-4ab4-a239-cc229414c09d";
export const now = Date.parse("2026-12-07T12:00:00Z");
export const json = (data: unknown, status = 200, headers = {}) => Response.json(data, { status, headers });
export const collection = (value: unknown[] = [], headers = {}) => json({ value }, 200, headers);
export function transport(handler: (url: URL, init?: RequestInit) => Response | Promise<Response>): typeof fetch {
  return (input, init) => Promise.resolve(handler(new URL(String(input)), init));
}
const server = { ...prefs, platform: "server", baseUrl: "https://devops.example.test:8443/tfs/" };
function client(fetch: typeof globalThis.fetch, target = prefs) {
  const { pat, ...config } = configure(target);
  return new Azure(config, pat, { fetch });
}

test("Services configuration separates Core, Graph, and Release hosts", () => {
  const { hosts, projectRoot, notifications } = configure(prefs);
  assert.deepEqual(hosts, {
    core: "https://dev.azure.com/sample",
    identity: "https://vssps.dev.azure.com/sample",
    release: "https://vsrm.dev.azure.com/sample",
  });
  assert.equal(projectRoot, "https://dev.azure.com/sample/Project%20Atlas");
  assert.equal(notifications.succeeded, false);
  assert.equal(notifications.canceled, false);
  assert.equal(notifications.approval, true);
});

test("Server preserves virtual directory, port, and collection and rejects unsafe preference URLs", () => {
  const configured = configure({ ...server, organization: "Default Collection" });
  assert.equal(configured.projectRoot, "https://devops.example.test:8443/tfs/Default%20Collection/Project%20Atlas");
  assert.equal(configured.hosts.core, configured.hosts.release);
  assert.throws(() => configure({ ...server, baseUrl: "http://devops.example.test/tfs" }), /HTTPS/u);
  assert.throws(() => configure({ ...server, baseUrl: "https://user:pass@devops.example.test/" }), /credentials/u);
  assert.throws(() => configure({ ...server, project: "../oops" }), /valid URL segment/u);
});

test("PR-only projects are deduplicated, scoped to the same organization, and independently cacheable", () => {
  const config = configure({ ...prefs, prOnlyProjects: "Extra Project, project atlas, Other, extra project " });
  const reordered = configure({ ...prefs, prOnlyProjects: "Other, Extra Project" });
  assert.deepEqual(config.prOnlyProjects, ["extra project", "Other"]);
  assert.equal(config.scope, configure(prefs).scope);
  assert.equal(config.snapshotScope, reordered.snapshotScope);
  assert.notEqual(config.snapshotScope, config.scope);
  assert.throws(() => configure({ ...prefs, prOnlyProjects: "https://other.example.test" }), /valid URL segment/u);
  assert.throws(() => configure({ ...prefs, prOnlyProjects: prefs.pat }), /only in the Personal Access Token/u);
});

test("version incompatibility retries and remembers a working version; permission failures don't retry", async () => {
  const seen: (string | null)[] = [];
  const api = client(
    transport((url) => {
      const version = url.searchParams.get("api-version");
      seen.push(version);
      if (version === "9.2") return json({ typeKey: "VssVersionNotSupportedException" }, 400);
      return json({ state: "ok" });
    }),
    { ...server, apiVersions: "build=9.2" },
  );
  assert.deepEqual((await api.get("build", "test", z.object({ state: z.string() }))).data, { state: "ok" });
  assert.deepEqual(seen, ["9.2", "7.0"]);
  let denied = 0;
  await assert.rejects(
    client(transport(() => (denied++, json({}, 403)))).get("build", "test", z.object({})),
    (error: ApiError) => error.status === 403,
  );
  assert.equal(denied, 1);
});

test("version discovery is reused within a refresh", async () => {
  const seen: (string | null)[] = [];
  const api = client(
    transport((url) => {
      const version = url.searchParams.get("api-version");
      seen.push(version);
      return version === "7.1" ? json({ typeKey: "VssResourceVersionNotSupportedException" }, 400) : json({});
    }),
  );
  await api.get("build", "one", z.object({}));
  await api.get("build", "two", z.object({}));
  assert.deepEqual(seen, ["7.1", "7.0", "7.0"]);
});

test("HTTP 400 identifies the rejected request and surfaces Azure's structured error", async () => {
  const api = client(
    transport(() =>
      json({ typeKey: "InvalidBuildQueryException", message: "Invalid status filter.\r\nUse a supported value." }, 400),
    ),
  );
  await assert.rejects(
    api.get("build", "build/builds", z.object({}), {
      project: true,
      query: { statusFilter: "inProgress,notStarted", continuationToken: "opaque-page-token" },
    }),
    (error: ApiError) => {
      assert.equal(error.status, 400);
      assert.match(error.message, /^build: Azure DevOps returned HTTP 400 for GET \/_apis\/build\/builds\?/u);
      assert.match(error.message, /statusFilter=inProgress%2CnotStarted/u);
      assert.match(error.message, /api-version=7\.1/u);
      assert.match(error.message, /continuation page/u);
      assert.match(error.message, /InvalidBuildQueryException.*Invalid status filter\. Use a supported value\./u);
      assert.doesNotMatch(error.message, /opaque-page-token|Project%20Atlas/u);
      return true;
    },
  );
});

test("HTTP 400 omits credential echoes and does not surface unstructured response bodies", async () => {
  const basic = Buffer.from(`:${prefs.pat}`).toString("base64");
  const bare = Buffer.from(prefs.pat).toString("base64");
  const continuationToken = "opaque&page";
  for (const response of [
    ...[prefs.pat, basic, bare, encodeURIComponent(continuationToken)].map((echo) =>
      json({ typeKey: "BadRequest", message: `Rejected value: ${echo}` }, 400),
    ),
    new Response(`<html>${prefs.pat}</html>`, { status: 400 }),
  ]) {
    await assert.rejects(
      client(transport(() => response)).get("build", "build/definitions", z.object({}), {
        query: { continuationToken },
      }),
      (error: ApiError) => {
        assert.match(error.message, /GET \/_apis\/build\/definitions\?api-version=7\.1/u);
        assert.ok(
          !error.message.includes(prefs.pat) && !error.message.includes(basic) && !error.message.includes(bare),
        );
        assert.doesNotMatch(error.message, /<html>|Rejected value:|opaque(?:&|%26)page/u);
        return true;
      },
    );
  }
});

test("HTTP 400 bounds the displayed Azure message", async () => {
  const api = client(transport(() => json({ message: "x".repeat(500) }, 400)));
  await assert.rejects(api.get("build", "build/definitions", z.object({})), /7\.1\. x{400}\.\.\.$/u);
});

test("response shape errors identify the request and field types without exposing values", async () => {
  const row = { status: "private-invalid-value" };
  for (const [payload, location] of [
    [{ value: [row] }, /value\[0\]\.status/u],
    [[row], /\[0\]\.status/u],
  ] as const) {
    const api = client(transport(() => json(payload)));
    await assert.rejects(
      api.list("build", "build/builds", z.object({ status: z.number() }), { query: { statusFilter: "completed" } }),
      (error: ApiError) => {
        assert.match(error.message, /unexpected response shape \(HTTP 200\) for GET \/_apis\/build\/builds\?/u);
        assert.match(error.message, /statusFilter=completed&api-version=7\.1/u);
        assert.match(error.message, location);
        assert.match(error.message, /expected number, received string/u);
        assert.doesNotMatch(error.message, /private-invalid-value/u);
        return true;
      },
    );
  }
});

test("transport is GET-only, refuses redirects, and redacts PATs from server and network errors", async () => {
  let requests = 0;
  const api = client(
    transport((url, init) => {
      requests++;
      assert.equal(url.hostname, "dev.azure.com");
      assert.equal(init?.method, "GET");
      assert.equal(init?.redirect, "manual");
      assert.match(String(new Headers(init?.headers).get("authorization")), /^Basic /u);
      return new Response(null, { status: 302, headers: { location: "https://external.example.test" } });
    }),
  );
  await assert.rejects(api.get("build", "test", z.object({})), /redirects are blocked/u);
  assert.equal(requests, 1);
  for (const fetch of [
    transport(() => json({ message: prefs.pat }, 400)),
    transport(() => json({ title: prefs.pat })),
    transport(() => {
      throw new Error(prefs.pat);
    }),
  ]) {
    await assert.rejects(client(fetch).get("build", "test", z.object({ title: z.string() })), (error: Error) => {
      assert.ok(!String(error.stack).includes(prefs.pat));
      return true;
    });
  }
});

test("token and offset pagination, including Azure returning fewer results than requested", async () => {
  const tokenApi = client(
    transport((url) =>
      url.searchParams.has("continuationToken")
        ? collection(["B"])
        : collection(["A"], { "x-ms-continuationtoken": "two&part" }),
    ),
  );
  assert.deepEqual(await tokenApi.list("build", "items", z.string(), { paging: "token" }), ["A", "B"]);
  const offsetApi = client(
    transport((url) => {
      const skip = url.searchParams.get("$skip");
      return collection(skip === "0" ? ["A"] : skip === "1" ? ["B"] : []);
    }),
  );
  assert.deepEqual(await offsetApi.list("git", "items", z.string(), { paging: "offset" }), ["A", "B"]);
  await assert.rejects(
    client(transport(() => collection(["A"], { "x-ms-continuationtoken": "loop" }))).list(
      "build",
      "items",
      z.string(),
      { paging: "token" },
    ),
    /repeated continuation token/u,
  );
});

test("concurrency is bounded and output ordering is deterministic", async () => {
  let inflight = 0;
  let peak = 0;
  const output = await mapBounded(
    [1, 2, 3, 4, 5],
    async (index) => {
      peak = Math.max(peak, ++inflight);
      await new Promise((resolve) => setTimeout(resolve, 8 - index));
      inflight--;
      return index * 2;
    },
    2,
  );
  assert.equal(peak, 2);
  assert.deepEqual(output, [2, 4, 6, 8, 10]);
});

test("identity normalization preserves case-sensitive Graph payloads and normalizes GUIDs and legacy aliases", () => {
  assert.deepEqual(
    identityKeys({
      id: `{${guid.toUpperCase()}}`,
      subjectDescriptor: "aad.MixedCase",
      descriptor: { identityType: "Microsoft.TeamFoundation.Identity", identifier: "S-123" },
    }),
    [`id:${guid}`, "graph:aad.MixedCase", "legacy:microsoft.teamfoundation.identity;s-123"],
  );
  assert.notDeepEqual(identityKeys({ descriptor: "aad.MixedCase" }), identityKeys({ descriptor: "aad.mixedcase" }));
});

test("transitive Graph memberships resolve storage keys, handle loops and match independent reviewer identities", async () => {
  const lookedUp: string[] = [];
  const api = client(
    transport((url) => {
      if (url.pathname.endsWith("connectionData"))
        return json({ authenticatedUser: { id: guid }, authorizedUser: { id: group1 } });
      if (url.searchParams.has("identityIds")) return collection([{ id: guid, subjectDescriptor: "aad.User" }]);
      if (url.searchParams.has("subjectDescriptors"))
        return collection([
          { id: group1, subjectDescriptor: "vssgp.Direct", displayName: "Build Reviewers" },
          { id: group2, subjectDescriptor: "vssgp.Indirect", displayName: "Engineering Reviewers" },
        ]);
      const key = url.pathname.split("/").at(-1)!;
      lookedUp.push(key);
      const parent = key === "aad.User" ? "vssgp.Direct" : key === "vssgp.Direct" ? "vssgp.Indirect" : "vssgp.Direct";
      return collection([{ containerDescriptor: parent }]);
    }),
  );
  const user = await currentUser(api);
  assert.equal(user.id, guid);
  const data = await memberships(api, user);
  assert.deepEqual(
    data.groups.map((group) => group.id),
    [group1, group2],
  );
  assert.deepEqual(lookedUp, ["aad.User", "vssgp.Direct", "vssgp.Indirect"]);
});

test("Server walks nested legacy Identity memberships in batches", async () => {
  const api = client(
    transport((url) => {
      assert.equal(url.hostname, "devops.example.test");
      if (url.searchParams.has("identityIds")) return collection([{ id: guid, memberOf: ["SID;alpha"] }]);
      if (url.searchParams.get("descriptors") === "SID;alpha") {
        return collection([
          { id: group1, descriptor: { identityType: "SID", identifier: "alpha" }, memberOf: ["SID;beta"] },
        ]);
      }
      return collection([{ id: group2, descriptor: "SID;beta", memberOf: ["sid;ALPHA"] }]);
    }),
    server,
  );
  assert.deepEqual(
    (await memberships(api, { id: guid })).groups.map((group) => group.id),
    [group1, group2],
  );
});

const candidate = {
  pullRequestId: 31,
  repository: { id: group1, name: "Relay" },
  creationDate: "2026-12-07T11:00:00Z",
  title: "Example",
  status: "active",
};

const viewer = { user: { id: guid }, groups: [{ id: group2, subjectDescriptor: "vssgp.Group" }] };

test("drafts and personal approvals are hidden by default and can be included independently", () => {
  const reviews = matchReviews(
    [
      { ...candidate, reviewers: [{ id: guid }] },
      { ...candidate, pullRequestId: 32, isDraft: true, reviewers: [{ id: guid }] },
      { ...candidate, pullRequestId: 33, reviewers: [{ id: guid, vote: 5 }] },
      { ...candidate, pullRequestId: 34, isDraft: true, reviewers: [{ id: guid, vote: 10 }] },
      { ...candidate, pullRequestId: 35, reviewers: [{ id: group2, vote: 10 }] },
    ],
    viewer,
    configure(prefs).projectRoot,
  );
  const ids = (visibility?: Parameters<typeof matchesReviewVisibility>[1]) =>
    reviews.filter((pr) => matchesReviewVisibility(pr, visibility)).map((pr) => Number(pr.key.split(":")[1]));
  assert.deepEqual(ids(), [31, 35]);
  assert.deepEqual(ids({ includeDrafts: true }), [31, 32, 35]);
  assert.deepEqual(ids({ includeApproved: true }), [31, 33, 35]);
  assert.deepEqual(ids({ includeDrafts: true, includeApproved: true }), [31, 32, 33, 34, 35]);
});

test("hiding failed required checks is opt-in and only hides confirmed failures", () => {
  const [review] = matchReviews([{ ...candidate, reviewers: [{ id: guid }] }], viewer, configure(prefs).projectRoot);
  const failed = { ...review, requiredChecks: "failed" as const };
  assert.equal(matchesReviewVisibility(failed), true);
  assert.equal(matchesReviewVisibility(failed, { hideFailedChecks: false }), true);
  assert.equal(matchesReviewVisibility(failed, { hideFailedChecks: true }), false);
  for (const requiredChecks of ["no-failures", "unavailable", undefined] as const) {
    assert.equal(matchesReviewVisibility({ ...review, requiredChecks }, { hideFailedChecks: true }), true);
  }
  const approved = { ...failed, assignments: review.assignments.map((assignment) => ({ ...assignment, vote: 10 })) };
  assert.equal(matchesReviewVisibility(approved, { includeApproved: true }), true);
  assert.equal(matchesReviewVisibility(approved, { includeApproved: true, hideFailedChecks: true }), false);
});

test("direct/group required and optional assignments, votes, deduplication, and author-only exclusion", () => {
  const result = matchReviews(
    [
      { ...candidate, reviewers: [{ id: guid, isRequired: true, vote: 0 }] },
      { ...candidate, reviewers: [{ descriptor: "vssgp.Group", isRequired: false, vote: -5 }] },
      { ...candidate, pullRequestId: 32, createdBy: { id: guid }, reviewers: [] },
      {
        ...candidate,
        pullRequestId: 33,
        createdBy: { id: guid },
        reviewers: [
          { id: guid, vote: 0 },
          { id: group2, isRequired: true },
        ],
      },
      { ...candidate, pullRequestId: 34, status: "completed", reviewers: [{ id: guid }] },
      ...[5, 10].flatMap((vote) => [
        { ...candidate, pullRequestId: 40 + vote, reviewers: [{ id: guid, vote }] },
        {
          ...candidate,
          pullRequestId: 40 + vote,
          reviewers: [
            { id: guid, vote: 0 },
            { id: group2, vote: 0 },
          ],
        },
      ]),
    ],
    {
      user: { id: guid },
      groups: [{ id: group2, subjectDescriptor: "vssgp.Group", displayName: "Core Reviewers" }],
    },
    configure(prefs).projectRoot,
  );
  assert.equal(result.length, 4);
  assert.equal(result.filter((pr) => matchesReviewVisibility(pr)).length, 2);
  assert.deepEqual(
    result.slice(2).map((pr) => pr.assignments.map((assignment) => [assignment.kind, assignment.vote])),
    [
      [
        ["direct", 5],
        ["group", 0],
      ],
      [
        ["direct", 10],
        ["group", 0],
      ],
    ],
  );
  assert.deepEqual(
    result[0].assignments.map((a) => [a.kind, a.required, a.vote]),
    [
      ["direct", true, 0],
      ["group", false, -5],
    ],
  );
  assert.equal(result[0].assignments[1].name, "Core Reviewers");
  assert.deepEqual(
    result[1].assignments.map((a) => [a.kind, a.required]),
    [
      ["direct", false],
      ["group", true],
    ],
  );
  assert.match(result[0].url, /\/_git\/[^/]+\/pullrequest\/31$/u);
});

test("group approval is not mistaken for the user's PR vote", () => {
  const result = matchReviews(
    [{ ...candidate, reviewers: [{ id: group2, vote: 10 }] }],
    viewer,
    configure(prefs).projectRoot,
  );
  assert.equal(result.length, 1);
});

test("PR groups use repository IDs and preserve review order within each repository", () => {
  const items = matchReviews(
    [
      { ...candidate, repository: { id: group1, name: "Zulu" }, reviewers: [{ id: guid }] },
      { ...candidate, pullRequestId: 32, repository: { id: group2, name: "Atlas" }, reviewers: [{ id: guid }] },
      {
        ...candidate,
        pullRequestId: 33,
        repository: { id: group1.toUpperCase(), name: "Zulu" },
        creationDate: "2026-12-07T11:30:00Z",
        reviewers: [{ id: guid }],
      },
    ],
    viewer,
    configure(prefs).projectRoot,
  );
  assert.deepEqual(
    groupReviewsByRepository(items).map((group) => [group.name, group.reviews.map((pr) => pr.key)]),
    [
      ["Atlas", [`${group2}:32`]],
      ["Zulu", [`${group1}:33`, `${group1}:31`]],
    ],
  );
});

test("PRs prefer the project reviewer query, then project candidates or bounded Server repository reads", async () => {
  const requests: URL[] = [];
  const api = client(
    transport((url) => {
      requests.push(url);
      if (url.pathname.endsWith("/git/pullrequests")) return json({}, 404);
      if (url.pathname.endsWith("repositories")) return collection([candidate.repository]);
      return collection(url.searchParams.get("$skip") === "0" ? [{ ...candidate, reviewers: [{ id: group2 }] }] : []);
    }),
    server,
  );
  assert.equal((await reviews(api, { user: { id: guid }, groups: [{ id: group2 }] })).length, 1);
  assert.equal(requests[0].searchParams.get("searchCriteria.reviewerId"), guid);
  assert.equal(requests[1].searchParams.get("searchCriteria.reviewerId"), null);
  assert.match(requests.at(-1)!.pathname, /repositories\/.+\/pullrequests$/u);
});

test("build and deployment status classification does not confuse partial, canceling, and canceled", () => {
  assert.equal(classify("inProgress"), "Running");
  assert.equal(classify("cancelling", "none"), "Cancellation Requested");
  assert.equal(classify("completed", "canceled"), "Canceled");
  assert.equal(classify("completed", "failed"), "Failed");
  assert.equal(classify("completed", "succeeded"), "Succeeded");
  assert.equal(classify("completed", "partiallySucceeded"), "Partially Succeeded");
  assert.equal(classify("postponed"), "Queued");
});

test("manual tasks require a current in-progress attempt and resource authorization is explicitly inferred", () => {
  const row: PipelineRow = {
    key: "build:100",
    pipeline: "CI",
    title: "CI #100",
    kind: "Run",
    state: "Running",
    url: "https://example.test",
  };
  const { rows: requests } = runRequests(
    row,
    [
      { id: "old", identifier: "Task1", state: "inProgress", attempt: 1, task: { name: "ManualValidation" } },
      { id: "new", identifier: "Task1", state: "completed", attempt: 2, task: { name: "ManualValidation" } },
      { id: "live", state: "inProgress", task: { name: "ManualValidation" } },
    ],
    ["This pipeline needs permission to access a resource before this run can continue."],
  );
  assert.deepEqual(
    requests.map((r) => r.state),
    ["Intervention Requested", "Permission Requested"],
  );
  assert.equal(requests[1].check, "Resource Authorization (Inferred)");
  assert.equal(requests[0].url, row.url);
});

test("project pipeline inventory retains paginated definitions, pending approvals and build results", async () => {
  const definitionOrders: (string | null)[] = [];
  const approvalId = (index: number) => `2fefc2ed-4718-4446-9e98-${String(index).padStart(12, "0")}`;
  const checkpoint = (index: number, state = "inProgress") => ({
    id: approvalId(index),
    type: "Checkpoint.Approval",
    state,
  });
  const api = client(
    transport((url) => {
      if (url.pathname.endsWith("build/definitions")) {
        const order = url.searchParams.get("queryOrder");
        definitionOrders.push(order);
        if (!url.searchParams.has("continuationToken"))
          return collection([{ id: 2, name: "CI" }], { "x-ms-continuationtoken": "2026-12-07T12:00:00Z" });
        if (!order)
          return json(
            {
              typeKey: "InvalidDefinitionQueryException",
              message: "Continuation token timestamp without query order is ambiguous.",
            },
            400,
          );
        return collection([{ id: 3, name: "New Pipeline" }]);
      }
      if (url.pathname.endsWith("build/builds"))
        return collection(
          url.searchParams.get("statusFilter") === "completed"
            ? [{ id: 42, definition: { id: 2, name: "CI" }, status: "completed", result: "failed" }]
            : [
                { id: 90, definition: { id: 5, name: "Deploy" }, status: "inProgress" },
                { id: 91, definition: { id: 6, name: "Verify" }, status: "inProgress" },
              ],
        );
      if (url.pathname.endsWith("/90/timeline"))
        return json({
          records: [
            checkpoint(1),
            checkpoint(3),
            checkpoint(4),
            checkpoint(5),
            checkpoint(9),
            checkpoint(10, "completed"),
          ],
        });
      if (url.pathname.endsWith("/91/timeline"))
        return json({ records: [checkpoint(2), checkpoint(6), checkpoint(7), checkpoint(8)] });
      if (url.pathname.endsWith("pipelines/approvals")) {
        assert.deepEqual(
          url.searchParams.get("approvalIds")?.split(",").sort(),
          Array.from({ length: 9 }, (_, index) => approvalId(index + 1)),
        );
        assert.equal(url.searchParams.get("$expand"), "steps");
        const direct = { status: "pending", assignedApprover: { id: guid } };
        const group = { status: "pending", assignedApprover: { descriptor: "vssgp.Group" } };
        return collection([
          { id: approvalId(1).toUpperCase(), status: "pending", steps: [direct] },
          { id: approvalId(2), status: "pending", steps: [group] },
          { id: approvalId(3), status: "pending", blockedApprovers: [{ id: guid }], steps: [group] },
          { id: approvalId(4), status: "pending", steps: [{ ...direct, assignedApprover: { id: group1 } }] },
          {
            id: approvalId(5),
            status: "pending",
            steps: [group, { status: "approved", actualApprover: { id: guid } }],
          },
          {
            id: approvalId(6),
            status: "pending",
            steps: [group, { status: "approved", actualApprover: { id: group1 } }],
          },
          { id: approvalId(7), status: "pending", steps: [{ ...direct, status: "uninitiated" }] },
          { id: approvalId(8), status: "approved", steps: [group] },
          { id: approvalId(9), status: "pending" },
          { id: approvalId(10), status: "pending", steps: [direct] },
        ]);
      }
      return json({}, 403);
    }),
  );
  const result = await pipelines(api, now, false, viewer);
  assert.deepEqual(definitionOrders, ["lastModifiedDescending", "lastModifiedDescending"]);
  assert.equal(result.approvals, "available");
  assert.equal(result.release, "unavailable");
  assert.equal(result.environments, "unavailable");
  assert.equal(result.rows.find((r) => r.key === "definition:3")?.state, "Not Run");
  assert.equal(result.rows.find((r) => r.key === "definition:2")?.state, "Failed");
  assert.deepEqual(
    result.rows
      .filter((r) => r.event === "approval")
      .sort((a, b) => a.key.localeCompare(b.key))
      .map((r) => [r.key, r.title, r.url]),
    [
      [
        `approval:${approvalId(1)}`,
        "Deploy #90",
        `${configure(prefs).projectRoot}/_build/results?buildId=90&view=results`,
      ],
      [
        `approval:${approvalId(2)}`,
        "Verify #91",
        `${configure(prefs).projectRoot}/_build/results?buildId=91&view=results`,
      ],
      [
        `approval:${approvalId(6)}`,
        "Verify #91",
        `${configure(prefs).projectRoot}/_build/results?buildId=91&view=results`,
      ],
    ],
  );
  assert.ok(result.notes.some((note) => note.includes("could not be verified")));
});

test("a live run's nested timeline can surface an actionable request with null identifiers", async () => {
  const api = client(
    transport((url) => {
      if (url.pathname.endsWith("build/definitions")) return collection([{ id: 5, name: "CI" }]);
      if (url.pathname.endsWith("build/builds")) {
        const live = { id: 42, definition: { id: 5, name: "CI" }, status: "inProgress" };
        return collection(url.searchParams.get("statusFilter") === "completed" ? [] : [live]);
      }
      if (url.pathname.endsWith("/timeline"))
        return json({ records: [{ id: "job", identifier: null, details: { id: "child" }, state: "inProgress" }] });
      if (url.pathname.endsWith("/timeline/child"))
        return json({
          records: [{ id: "validation", identifier: null, refName: "ManualValidation", state: "inProgress" }],
        });
      return collection();
    }),
  );
  const data = await pipelines(api, now, false, viewer);
  const request = data.rows.find((row) => row.check === "Manual Validation");
  assert.equal(request?.state, "Intervention Requested");
  assert.equal(request.key, "build:42:validation:validation:1");
});

test("classic release access is probed, read-only, and detects pending approvals and interventions", async () => {
  const options = [{ id: 1, name: "Production" }];
  const api = client(
    transport((url) => {
      assert.equal(url.hostname, "vsrm.dev.azure.com");
      if (url.pathname.endsWith("definitions")) return collection(options);
      if (url.pathname.endsWith("releases"))
        return collection([
          {
            id: 2,
            name: "Release 2",
            status: "active",
            releaseDefinition: options[0],
            environments: [{ id: 3, name: "Prod", status: "inProgress" }],
          },
        ]);
      if (url.pathname.endsWith("approvals")) {
        if (url.searchParams.get("includeMyGroupApprovals") !== "false")
          return json(
            { typeKey: "InvalidRequestException", message: "VS4029130: Invalid parameter combination." },
            400,
          );
        assert.equal(url.searchParams.has("assignedToFilter"), false);
        const stageApproval = {
          release: { id: 2, name: "Release 2" },
          releaseEnvironment: { id: 3, name: "Prod" },
          approvalType: "preDeploy",
          attempt: 1,
        };
        if (url.searchParams.get("statusFilter") === "approved") {
          assert.equal(url.searchParams.get("releaseIdsFilter"), "2");
          return collection([{ ...stageApproval, id: 4, status: "approved", approvedBy: { id: guid } }]);
        }
        assert.equal(url.searchParams.get("statusFilter"), "pending");
        assert.equal(url.searchParams.has("releaseIdsFilter"), false);
        return collection([
          { ...stageApproval, id: 5, status: "pending", approver: { id: group2 } },
          { ...stageApproval, id: 6, attempt: 2, status: "pending", approver: { id: group2 } },
          { ...stageApproval, id: 7, approvalType: "postDeploy", status: "pending", approver: { id: guid } },
          { ...stageApproval, id: 8, attempt: 2, status: "pending", approver: { id: group1 } },
        ]);
      }
      return collection([{ id: 5, status: "pending", name: "Confirm migration" }]);
    }),
  );
  const data = await classicReleases(api, now, false, viewer);
  assert.equal(data.available, true);
  assert.ok(data.rows.some((r) => r.state === "Intervention Requested"));
  assert.deepEqual(
    data.rows.filter((r) => r.state === "Approval Requested").map((r) => r.key),
    ["classic-approval:6", "classic-approval:7"],
  );
  let probes = 0;
  const denied = client(transport(() => (probes++, json({}, 403))));
  assert.deepEqual(await classicReleases(denied, now, false, viewer), { available: false, rows: [] });
  assert.deepEqual(await classicReleases(denied, now, true, viewer), { available: false, rows: [] });
  assert.equal(probes, 1);
});
