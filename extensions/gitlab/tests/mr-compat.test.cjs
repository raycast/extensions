const assert = require("node:assert/strict");
const test = require("node:test");
const fs = require("node:fs");
const path = require("node:path");
const ts = require("typescript");

function load(file, mocks) {
  const source = fs.readFileSync(path.join(__dirname, "../src", file), "utf8");
  const { outputText } = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX },
  });
  const exports = {};
  new Function("require", "exports", outputText)((name) => mocks[name] ?? require(name), exports);
  return exports;
}

const apollo = require("@apollo/client/core");
const {
  GraphQLError,
  print,
  parse,
  buildSchema,
  validate,
  NoUnusedVariablesRule,
  NoUndefinedVariablesRule,
} = require("graphql");

function setup(query) {
  const mocks = {
    "@apollo/client": apollo,
    "../common": {
      getGitLabGQL: () => ({ client: { query } }),
      gitlab: { getMyself: async () => ({ username: "me" }) },
    },
    "../gitlabapi": {},
    "../utils": { getIdFromGqlId: Number, projectFullPathFromWebUrl: () => "group/project" },
    "./mr": {
      MRScope: {
        all: "all",
        created_by_me: "created_by_me",
        assigned_to_me: "assigned_to_me",
        reviews_for_me: "reviews_for_me",
      },
      MRState: { all: "all" },
    },
  };
  mocks["./mr_compat"] = load("components/mr_compat.ts", mocks);
  return load("components/mr_gql.ts", mocks);
}

const missing = ["closedAt", "resolvedDiscussionsCount", "resolvableDiscussionsCount"].map(
  (field) => "Field '" + field + "' doesn't exist on type 'MergeRequest'",
);
function validation(messages) {
  return new apollo.ApolloError({ graphQLErrors: messages.map((message) => new GraphQLError(message)) });
}
const row = {
  id: "1",
  iid: "1",
  title: "Fix page",
  draft: false,
  labels: { nodes: [{ title: "bug" }] },
  project: { archived: false },
};
const project = { fullPath: "group/project" };
const pageInfo = { hasNextPage: false };

test("modern project requests retain full fields and server filtering", async () => {
  const api = setup(async ({ query, variables }) => {
    assert.match(print(query), /resolvedDiscussionsCount/);
    assert.equal(variables.search, "Fix");
    assert.deepEqual(variables.in, ["TITLE"]);
    return { data: { project: { mergeRequests: { pageInfo, nodes: [{ ...row, resolvedDiscussionsCount: 2 }] } } } };
  });
  const result = await api.fetchMergeRequestsGqlPage({
    project,
    params: { search: "Fix" },
    page: 0,
    cacheKey: "modern",
  });
  assert.equal(result.mergeRequests[0].resolved_discussions_count, 2);
});

test("17.1 project search skips empty pages, retains supported labels and resumes by cursor", async () => {
  const cursors = [];
  const api = setup(async ({ query, variables }) => {
    cursors.push(variables.after);
    if (cursors.length === 1)
      throw validation([
        ...missing,
        ...["search", "in"].map((name) => "Field 'mergeRequests' doesn't accept argument '" + name + "'"),
      ]);
    const text = print(query);
    assert.deepEqual(
      validate(buildSchema("type Query { id: ID }"), parse(text), [NoUnusedVariablesRule, NoUndefinedVariablesRule]),
      [],
    );
    assert.doesNotMatch(
      text,
      /closedAt|resolvedDiscussionsCount|resolvableDiscussionsCount|IssuableSearchableField|\$search|\$in\b/,
    );
    assert.deepEqual(variables.labelName, ["bug"]);
    assert.ok(!("search" in variables));
    const nodes = variables.after ? [row] : [{ ...row, title: "Unrelated" }];
    const pageInfo =
      variables.after === "b" ? { hasNextPage: false } : { hasNextPage: true, endCursor: variables.after ? "b" : "a" };
    return { data: { project: { mergeRequests: { nodes, pageInfo } } } };
  });
  const options = { project, cacheKey: "legacy", params: { search: "FIX", labels: "bug" } };
  const first = await api.fetchMergeRequestsGqlPage({ ...options, page: 0 });
  assert.equal(first.mergeRequests.length, 1);
  assert.equal(first.hasMore, true);
  assert.equal((await api.fetchMergeRequestsGqlPage({ ...options, page: 1 })).hasMore, false);
  assert.deepEqual(cursors, [undefined, undefined, "a", "b"]);
});

for (const [scope, connection] of [
  ["created_by_me", "authoredMergeRequests"],
  ["assigned_to_me", "assignedMergeRequests"],
  ["reviews_for_me", "reviewRequestedMergeRequests"],
]) {
  test(connection + " menu filters and pipeline status survive older schemas", async () => {
    let attempts = 0;
    const api = setup(async ({ query, variables }) => {
      const args = ["search", "in", "labelName", "draft", "includeArchived"];
      if (!attempts++)
        throw validation([
          ...missing,
          "Field 'name' doesn't exist on type 'DetailedStatus'",
          "IssuableSearchableField isn't a defined input type (on $in)",
          ...args.map((name) => "Field '" + connection + "' doesn't accept argument '" + name + "'"),
          ...args.map((name) => "Variable $" + name + " is declared by CurrentUserAuthoredMergeRequests but not used"),
        ]);
      const text = print(query);
      assert.deepEqual(
        validate(buildSchema("type Query { id: ID }"), parse(text), [NoUnusedVariablesRule, NoUndefinedVariablesRule]),
        [],
      );
      assert.doesNotMatch(
        text,
        /IssuableSearchableField|detailedStatus\s*\{[^}]*name|\$(labelName|draft|includeArchived|search|in)\b/,
      );
      assert.match(text, /author\s*\{[^}]*name/);
      assert.match(text, /\barchived\b/);
      assert.match(text, /\bdraft\b/);
      for (const name of args) assert.ok(!(name in variables));
      const nodes = [
        { ...row, draft: true },
        { ...row, labels: { nodes: [] } },
        { ...row, project: { archived: true } },
        { ...row, title: "Other" },
        { ...row, headPipeline: { id: "2", detailedStatus: { label: "Passed" } } },
      ];
      return { data: { currentUser: { [connection]: { pageInfo, nodes } } } };
    });
    const rows = await api.fetchMergeRequestsGqlList({
      params: { scope, state: "opened", labels: ["bug"], search: "fix", non_archived: true, wip: "no" },
    });
    assert.equal(rows.length, 1);
    assert.equal(rows[0].head_pipeline.status, "passed");
    assert.equal(attempts, 2);
  });
}

test("single merge request reuses the compatible fragment", async () => {
  let attempts = 0;
  const api = setup(async ({ query }) => {
    if (!attempts++) throw validation(missing);
    assert.doesNotMatch(print(query), /closedAt/);
    return { data: { project: { mergeRequest: row } } };
  });
  assert.equal((await api.fetchMergeRequestGqlByProjectIid(project, 1)).title, row.title);
});

test("authentication, transport and unrelated validation errors propagate without retry", async () => {
  for (const error of [
    new apollo.ApolloError({ networkError: new Error("401") }),
    new Error("offline"),
    validation([...missing, "Forbidden"]),
    validation(["unknown field"]),
  ]) {
    let attempts = 0;
    const api = setup(async () => {
      attempts++;
      throw error;
    });
    await assert.rejects(
      api.fetchMergeRequestsGqlPage({ project, params: {}, page: 0, cacheKey: "error" }),
      (caught) => caught === error,
    );
    assert.equal(attempts, 1);
  }
});
