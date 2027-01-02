import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import ts from "typescript";

// Exercise real implementations with synthetic Raycast exports and HTTP
// responses; no Raycast process, credentials, or running server is used.
let sequence = 0;
const fixtures = new Map();
globalThis.__omlxReviewFixtures = fixtures;
const uri = (code) =>
  `data:text/javascript;base64,${Buffer.from(code).toString("base64")}`;
async function compile(path, replacements = {}, append = "") {
  const source = await readFile(new URL(path, import.meta.url), "utf8");
  let code =
    ts.transpileModule(source, {
      compilerOptions: {
        target: ts.ScriptTarget.ES2022,
        module: ts.ModuleKind.ESNext,
        jsx: ts.JsxEmit.ReactJSX,
      },
    }).outputText + append;
  for (const [name, replacement] of Object.entries(replacements)) {
    code = code.replaceAll(JSON.stringify(name), JSON.stringify(replacement));
  }
  return uri(code);
}
function deferred() {
  let resolve;
  const promise = new Promise((r) => {
    resolve = r;
  });
  return { promise, resolve };
}
const json = (data, status = 200) =>
  new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json" },
  });
const task = {
  task_id: "same-id",
  repo_id: "example/model",
  status: "downloading",
  progress: 10,
  downloaded_size: 10,
  total_size: 100,
  error: "",
  created_at: 0,
  started_at: 0,
  completed_at: 0,
  retry_count: 0,
};

async function harness(t, handler) {
  const id = ++sequence;
  const fixture = { toasts: [], requests: [] };
  fixtures.set(id, fixture);
  const api = uri(`
    const fixture = globalThis.__omlxReviewFixtures.get(${id});
    export const getPreferenceValues = () => ({ serverUrl: "https://omlx.example.invalid/v1", apiKey: "<YOUR_API_KEY>" });
    export const showToast = async (options) => { fixture.toasts.push(options); return options; };
    export const open = async () => {};
    export const Toast = { Style: { Success: "success" } };
    export const Tool = {};
    export const AI = {};
    export const Icon = new Proxy({}, { get: (_, name) => name });
    export const Color = new Proxy({}, { get: (_, name) => name });
    export const Action = { Style: { Destructive: "destructive" } };
    export const ActionPanel = {};
    export const List = {};
  `);
  const libUri = await compile("../src/lib/omlx.ts", { "@raycast/api": api });
  const lib = await import(libUri);
  const original = globalThis.fetch;
  globalThis.fetch = async (url, options) => {
    const path = new URL(url).pathname;
    fixture.requests.push({ path, params: new URL(url).searchParams, options });
    if (path === "/admin/api/login") {
      return new Response("{}", {
        headers: { "set-cookie": "omlx_admin_session=test-session; Path=/" },
      });
    }
    return handler(path, options);
  };
  t.after(() => {
    globalThis.fetch = original;
    fixtures.delete(id);
  });
  return { ...fixture, lib, libUri, api };
}

test("Hugging Face search and recommendations send the selected format", async (t) => {
  const h = await harness(t, () => json({ models: [], trending: [], popular: [] }));
  await h.lib.searchHfModels("example", 20, "gguf");
  await h.lib.fetchRecommendedModels("all");
  const [, search, recommended] = h.requests;
  assert.equal(search.params.get("model_format"), "gguf");
  assert.equal(recommended.params.get("model_format"), "all");
  assert.equal(recommended.params.get("mlx_only"), "false");
});

test("GGUF downloads send only the chosen variant, missing shards and projector", async (t) => {
  const files = [
    { name: "q4-1.gguf", kind: "gguf", size: 4, group: "q4", mmproj: "vision.gguf", local: true },
    { name: "q4-2.gguf", kind: "gguf", size: 5, group: "q4", mmproj: "vision.gguf" },
    { name: "q8.gguf", kind: "gguf", size: 9 },
    { name: "vision.gguf", kind: "mmproj", size: 2 },
  ];
  const h = await harness(t, (path) =>
    json(path.endsWith("/model-info") ? { layout: "gguf", files } : { task }),
  );
  const repo = await h.lib.fetchHfRepoInfo("example/model");
  const [q4, q8] = h.lib.ggufDownloadOptions(repo.files);
  assert.equal(q4.size, 7);
  assert.deepEqual(q8.paths, ["q8.gguf"]);
  await h.lib.startHfDownload("example/model", q4.paths);
  const [, info, download] = h.requests;
  assert.equal(info.params.get("repo_id"), "example/model");
  assert.deepEqual(JSON.parse(download.options.body), {
    repo_id: "example/model",
    files: ["q4-2.gguf", "vision.gguf"],
  });
});

test("GGUF support starts with oMLX 0.7.1 stable", async (t) => {
  const { lib } = await harness(t, () => json({}));
  assert.equal(lib.supportsHfGguf("0.7.0"), false);
  assert.equal(lib.supportsHfGguf("0.7.1rc1"), false);
  assert.equal(lib.supportsHfGguf("0.7.1"), true);
  assert.equal(lib.supportsHfGguf("v0.8.5"), true);
});

test("concurrent update checks share the in-flight result", async (t) => {
  const pending = deferred();
  const h = await harness(t, () => pending.promise);
  const checks = [
    h.lib.checkUpdateOnce(),
    h.lib.checkUpdateOnce(),
    h.lib.checkUpdateOnce(),
  ];
  pending.resolve(json({ update_available: true, latest_version: "1.2.3" }));
  const results = await Promise.all(checks);
  assert.ok(results.every((r) => r?.latest_version === "1.2.3"));
  assert.equal(
    h.requests.filter((r) => r.path.endsWith("update-check")).length,
    1,
  );
});

test("concurrent notifications and repeated polling show one passive toast", async (t) => {
  const h = await harness(t, () =>
    json({ update_available: true, latest_version: "1.2.3" }),
  );
  await h.lib.checkUpdateOnce();
  await Promise.all([
    h.lib.notifyIfUpdateAvailable(),
    h.lib.notifyIfUpdateAvailable(),
    h.lib.notifyIfUpdateAvailable(),
  ]);
  await h.lib.notifyIfUpdateAvailable();
  assert.equal(h.toasts.length, 1);
  // Explicit checks are not blocked by the passive notification cache.
  await h.lib.checkForUpdate();
  assert.equal(
    h.requests.filter((r) => r.path.endsWith("update-check")).length,
    2,
  );
});

for (const scenario of ["no update", "failed check"]) {
  test(`${scenario}: no toast, no repeated passive requests`, async (t) => {
    const h = await harness(t, () =>
      scenario === "no update"
        ? json({ update_available: false })
        : json({ detail: "failure" }, 500),
    );
    await Promise.all([
      h.lib.notifyIfUpdateAvailable(),
      h.lib.notifyIfUpdateAvailable(),
    ]);
    await h.lib.notifyIfUpdateAvailable();
    assert.equal(h.toasts.length, 0);
    assert.equal(
      h.requests.filter((r) => r.path.endsWith("update-check")).length,
      1,
    );
  });
}

test("mixed downloads preserve source even when task IDs collide", async (t) => {
  const h = await harness(t, () => json({ tasks: [task] }));
  const { tasks, errors } = await h.lib.fetchDownloads();
  assert.deepEqual(errors, {});
  assert.deepEqual(
    tasks.map((d) => `${d.source}:${d.task_id}`),
    ["huggingface:same-id", "modelscope:same-id"],
  );
});

test("documented optional ModelScope unavailability preserves HuggingFace tasks", async (t) => {
  const h = await harness(t, (path) =>
    path.includes("/ms/")
      ? json({ detail: "ModelScope downloader not initialized" }, 503)
      : json({ tasks: [task] }),
  );
  const { tasks, errors } = await h.lib.fetchDownloads();
  assert.deepEqual(errors, {});
  assert.deepEqual(
    tasks.map((d) => d.source),
    ["huggingface"],
  );
});

for (const status of [401, 403, 500, 503]) {
  test(`ModelScope ${status} failure is surfaced while HuggingFace tasks stay visible`, async (t) => {
    const h = await harness(t, (path) =>
      path.includes("/ms/")
        ? json({ detail: "Unexpected failure" }, status)
        : json({ tasks: [task] }),
    );
    const { tasks, errors } = await h.lib.fetchDownloads();
    assert.deepEqual(
      tasks.map((d) => d.source),
      ["huggingface"],
    );
    assert.match(errors.modelscope, /Failed to fetch ModelScope tasks/);
    assert.match(errors.modelscope, /Unexpected failure/);
  });
}

test("ModelScope network and malformed JSON errors are surfaced per source", async (t) => {
  let networkError = true;
  const h = await harness(t, (path) => {
    if (!path.includes("/ms/")) return json({ tasks: [task] });
    if (networkError) throw new Error("Synthetic network failure");
    return new Response("invalid JSON");
  });
  const first = await h.lib.fetchDownloads();
  assert.deepEqual(
    first.tasks.map((d) => d.source),
    ["huggingface"],
  );
  assert.match(first.errors.modelscope, /Synthetic network failure/);
  networkError = false;
  const second = await h.lib.fetchDownloads();
  assert.match(
    second.errors.modelscope,
    /Failed to fetch ModelScope tasks|not valid JSON/,
  );
});

test("both download backends failing is an explicit failure", async (t) => {
  const h = await harness(t, () => json({ detail: "Backend down" }, 500));
  await assert.rejects(
    h.lib.fetchDownloads(),
    (error) => error instanceof Error && error.message.includes("; "),
  );
});

const malformedTaskShapes = [
  ["null response", null],
  ["array response", []],
  ["missing tasks key", {}],
  ["null tasks", { tasks: null }],
  ["non-array tasks", { tasks: {} }],
  ["non-object task entries", { tasks: [task, "garbage"] }],
  ["null task entry", { tasks: [task, null] }],
  ["array task entry", { tasks: [task, []] }],
  ["empty task entry", { tasks: [task, {}] }],
  ...[
    "task_id",
    "repo_id",
    "status",
    "progress",
    "total_size",
    "downloaded_size",
  ].map((field) => {
    const entry = { ...task };
    delete entry[field];
    return [`missing ${field}`, { tasks: [task, entry] }];
  }),
  ...[
    ["task_id", 123],
    ["task_id", null],
    ["repo_id", {}],
    ["repo_id", null],
    ["status", "unknown"],
    ["status", null],
    ["status", 1],
    ["progress", "10"],
    ["progress", null],
    ["total_size", "100"],
    ["total_size", null],
    ["downloaded_size", "10"],
    ["downloaded_size", null],
    ["error", { message: "failed" }],
    ["error", 1],
    ["completed_at", "123"],
    ["completed_at", {}],
  ].map(([field, value]) => [
    `invalid ${field} (${JSON.stringify(value)})`,
    { tasks: [task, { ...task, [field]: value }] },
  ]),
];

for (const [source, label, route, healthySource] of [
  ["huggingface", "HuggingFace", "/hf/", "modelscope"],
  ["modelscope", "ModelScope", "/ms/", "huggingface"],
]) {
  for (const [name, payload] of malformedTaskShapes) {
    test(`malformed ${source} ${name} becomes a per-source error while the other backend stays visible`, async (t) => {
      const h = await harness(t, (path) =>
        path.includes(route) ? json(payload) : json({ tasks: [task] }),
      );
      const { tasks, errors } = await h.lib.fetchDownloads();
      assert.deepEqual(tasks, [{ ...task, source: healthySource }]);
      assert.deepEqual(errors, {
        [source]: `Invalid ${label} tasks response`,
      });

      const tool = await import(
        await compile("../src/tools/get-download-progress.ts", {
          "@raycast/api": h.api,
          "../lib/omlx": h.libUri,
        })
      );
      const result = await tool.default();
      assert.deepEqual(result.downloads, [
        {
          taskId: task.task_id,
          repoId: task.repo_id,
          source: healthySource,
          status: task.status,
          progress: "10%",
          downloaded: "10.0 B",
          totalSize: "100.0 B",
          error: undefined,
        },
      ]);
      assert.equal(result.sourceErrors.length, 1);
      assert.ok(result.sourceErrors[0].endsWith(errors[source]));
    });
  }

  for (const field of [
    "progress",
    "total_size",
    "downloaded_size",
    "completed_at",
  ]) {
    test(`malformed ${source} non-finite ${field} is rejected`, async (t) => {
      const h = await harness(t, (path) =>
        path.includes(route)
          ? new Response(
              `{"tasks":[${JSON.stringify(task).replace(
                `"${field}":${task[field]}`,
                `"${field}":1e400`,
              )}]}`,
              { headers: { "Content-Type": "application/json" } },
            )
          : json({ tasks: [task] }),
      );
      const { tasks, errors } = await h.lib.fetchDownloads();
      assert.deepEqual(tasks, [{ ...task, source: healthySource }]);
      assert.equal(errors[source], `Invalid ${label} tasks response`);
    });
  }

  test(`malformed ${source} response with no healthy downloads stays visible in progress tool`, async (t) => {
    const h = await harness(t, (path) =>
      path.includes(route) ? json({ tasks: [{}] }) : json({ tasks: [] }),
    );
    const tool = await import(
      await compile("../src/tools/get-download-progress.ts", {
        "@raycast/api": h.api,
        "../lib/omlx": h.libUri,
      })
    );
    const result = await tool.default();
    assert.deepEqual(result.downloads, []);
    assert.equal(result.message, "Some download sources could not be fetched");
    assert.equal(result.sourceErrors.length, 1);
    assert.ok(
      result.sourceErrors[0].endsWith(`Invalid ${label} tasks response`),
    );
  });

  test(`${source} task validation accepts optional metadata and all upstream statuses`, async (t) => {
    const entries = [
      "pending",
      "downloading",
      "completed",
      "failed",
      "cancelled",
    ].map((status, index) => ({
      task_id: `task-${index}`,
      repo_id: "example/model",
      status,
      progress: 0,
      total_size: 0,
      downloaded_size: 0,
      ...(index % 2 === 0 ? { error: null, completed_at: null } : {}),
      speed_bps: 0,
    }));
    const h = await harness(t, (path) =>
      json({ tasks: path.includes(route) ? entries : [] }),
    );
    const result = await h.lib.fetchDownloads();
    assert.deepEqual(
      result.tasks,
      entries.map((entry) => ({ ...entry, source })),
    );
    assert.deepEqual(result.errors, {});
  });
}

test("both backends returning malformed shapes is an explicit failure", async (t) => {
  const h = await harness(t, () => json({}));
  await assert.rejects(
    h.lib.fetchDownloads(),
    (error) =>
      error instanceof Error &&
      /Invalid HuggingFace tasks response/.test(error.message) &&
      /Invalid ModelScope tasks response/.test(error.message),
  );
});

test("download progress never reports no downloads when a source failed", async (t) => {
  const h = await harness(t, (path) =>
    path.includes("/ms/")
      ? json({ detail: "Unexpected failure" }, 500)
      : json({ tasks: [] }),
  );
  const tool = await import(
    await compile("../src/tools/get-download-progress.ts", {
      "@raycast/api": h.api,
      "../lib/omlx": h.libUri,
    })
  );
  const result = await tool.default();
  assert.deepEqual(result.downloads, []);
  assert.match(result.message, /could not be fetched/);
  assert.match(result.sourceErrors[0], /ModelScope/);
});

test("ModelScope client actions use source-specific encoded task endpoints", async (t) => {
  const h = await harness(t, () => json({ success: true }));
  await h.lib.cancelMsDownload("task/one");
  await h.lib.retryMsDownload("task/one");
  await h.lib.removeMsTask("task/one");
  assert.deepEqual(
    h.requests
      .filter((r) => !r.path.endsWith("login"))
      .map((r) => [r.path, r.options.method]),
    [
      ["/admin/api/ms/cancel/task%2Fone", "POST"],
      ["/admin/api/ms/retry/task%2Fone", "POST"],
      ["/admin/api/ms/task/task%2Fone", "DELETE"],
    ],
  );
});

test("cancel tool routes ModelScope explicitly and defaults old callers to HuggingFace", async (t) => {
  const h = await harness(t, () => json({ success: true }));
  const tool = await import(
    await compile("../src/tools/cancel-download.ts", {
      "@raycast/api": h.api,
      "../lib/omlx": h.libUri,
    })
  );
  await tool.default({ taskId: "same-id", source: "modelscope" });
  await tool.default({ taskId: "same-id" });
  assert.deepEqual(
    h.requests.filter((r) => !r.path.endsWith("login")).map((r) => r.path),
    ["/admin/api/ms/cancel/same-id", "/admin/api/hf/cancel/same-id"],
  );
});

test("Manage Downloads actions route cancel/retry/remove to the row's source", async (t) => {
  const h = await harness(t, () => json({ success: true }));
  const react = uri(
    "export const useCallback = x => x; export const useEffect = () => {}; export const useRef = () => ({}); export const useState = () => [];",
  );
  const jsx = uri(
    "export const jsx = (type, props) => ({type,props}); export const jsxs = jsx;",
  );
  const component = await import(
    await compile(
      "../src/manage-downloads.tsx",
      {
        "@raycast/api": h.api,
        "./lib/omlx": h.libUri,
        react,
        "react/jsx-runtime": jsx,
      },
      "\nexport { TaskItem };",
    )
  );
  const actions = (node, list = []) => {
    if (!node || typeof node !== "object") return list;
    if (node.props?.onAction) list.push(node.props);
    for (const child of Object.values(node)) {
      if (Array.isArray(child)) child.forEach((n) => actions(n, list));
      else if (child && typeof child === "object") actions(child, list);
    }
    return list;
  };
  for (const source of ["huggingface", "modelscope"]) {
    for (const [status, title] of [
      ["downloading", "Cancel Download"],
      ["failed", "Retry Download"],
      ["completed", "Remove"],
    ]) {
      const row = component.TaskItem({
        task: { ...task, source, status },
        onRefresh: async () => {},
      });
      await actions(row)
        .find((action) => action.title === title)
        .onAction();
    }
  }
  assert.deepEqual(
    h.requests.filter((r) => !r.path.endsWith("login")).map((r) => r.path),
    [
      "/admin/api/hf/cancel/same-id",
      "/admin/api/hf/retry/same-id",
      "/admin/api/hf/task/same-id",
      "/admin/api/ms/cancel/same-id",
      "/admin/api/ms/retry/same-id",
      "/admin/api/ms/task/same-id",
    ],
  );
});

test("non-chat model types are detected without false positives on chat models", async (t) => {
  const api = uri(
    'export const getPreferenceValues = () => ({});\nexport const open = async () => {};\nexport const showToast = async () => ({});\nexport const Toast = { Style: { Success: "success" } };',
  );
  const lib = await import(
    await compile("../src/lib/omlx.ts", { "@raycast/api": api })
  );
  assert.equal(lib.isNonChatModelType("s3_tokenizer_v2"), true);
  assert.equal(lib.isNonChatModelType("bert"), true);
  assert.equal(lib.isNonChatModelType("modernbert"), true);
  assert.equal(lib.isNonChatModelType("colqwen2_5"), true);
  assert.equal(lib.isNonChatModelType("jina_reranker"), true);
  assert.equal(lib.isNonChatModelType("qwen3_5", "Qwen3-Embedding-4B"), true);
  assert.equal(lib.isNonChatModelType("qwen3_5", "Qwen3.8-27B-4bit"), false);
  assert.equal(lib.isNonChatModelType("qwen3_5"), false);
  assert.equal(lib.isNonChatModelType("qwen3_5_vl"), false);
  assert.equal(lib.isNonChatModelType(""), false);
  assert.equal(lib.nonChatModelKind("s3_tokenizer_v2"), "tokenizer");
  assert.equal(
    lib.nonChatModelKind("qwen3_5", "Qwen3-Reranker-8B"),
    "reranker",
  );
  assert.equal(lib.nonChatModelKind("jina_reranker"), "reranker");
  assert.equal(
    lib.nonChatModelKind("qwen3_5", "Qwen3-Embedding-4B"),
    "embedding",
  );
  assert.equal(lib.nonChatModelKind("qwen3_5"), null);
});

test("cache-sourced models are detected by Hub cache paths", async (t) => {
  const api = uri(
    'export const getPreferenceValues = () => ({});\nexport const open = async () => {};\nexport const showToast = async () => ({});\nexport const Toast = { Style: { Success: "success" } };',
  );
  const lib = await import(
    await compile("../src/lib/omlx.ts", { "@raycast/api": api })
  );
  assert.equal(
    lib.isCacheSourcedModel(
      "/Users/x/.cache/huggingface/hub/models--org--name/snapshots/abc",
    ),
    true,
  );
  assert.equal(
    lib.isCacheSourcedModel("/Users/x/.cache/modelscope/hub/models--org--name"),
    true,
  );
  assert.equal(
    lib.isCacheSourcedModel(
      "/Users/x/.omlx/models/mlx-community/Qwen3-8B-4bit",
    ),
    false,
  );
  assert.equal(lib.isCacheSourcedModel(""), false);
  assert.equal(lib.isCacheSourcedModel(undefined), false);
});

test("an interrupted completion never flushes a pending tool call", async (t) => {
  const h = await harness(
    t,
    () =>
      new Response(
        new ReadableStream({
          start(controller) {
            controller.enqueue(
              new TextEncoder().encode(
                'data: {"choices":[{"delta":{"tool_calls":[{"index":0,"id":"call_1","function":{"name":"noop","arguments":"{}"}}]}}]}\n\n',
              ),
            );
          },
          pull(controller) {
            controller.error(new Error("Synthetic stream interruption"));
          },
        }),
      ),
  );
  const parserUri = await compile("../src/sse-parser.ts");
  const provider = await import(
    await compile("../src/models.ts", {
      "@raycast/api": h.api,
      "./lib/omlx": h.libUri,
      "./sse-parser": parserUri,
    })
  );
  const parts = [];
  await assert.rejects(async () => {
    for await (const part of provider.streamCompletion(
      { id: "synthetic-model" },
      { messages: [] },
    ))
      parts.push(part);
  }, /Synthetic stream interruption/);
  assert.deepEqual(parts, []);
});

function completionStream(deltas) {
  return () =>
    new Response(
      new ReadableStream({
        start(controller) {
          for (const delta of deltas) {
            controller.enqueue(new TextEncoder().encode(delta));
          }
          controller.close();
        },
      }),
    );
}

const toolCallEvent = (args) =>
  `data: {"choices":[{"delta":{"tool_calls":[{"index":0,"id":"call_1","function":{"name":"tool_under_test","arguments":"${args}"}}]},"finish_reason":null}]}

`;
const finishEvent =
  'data: {"choices":[{"delta":{},"finish_reason":"tool_calls"}]}\n\n';

for (const [name, schema, args, expected] of [
  ["parameterless tool with no schema", undefined, "", {}],
  [
    "optional-only schema",
    { type: "object", properties: { x: { type: "string" } } },
    "",
    {},
  ],
  [
    "nullable object schema",
    { type: ["object", "null"], properties: { x: { type: "string" } } },
    "",
    {},
  ],
  ["empty required list", { type: "object", required: [] }, "", {}],
  [
    "zero property bounds",
    { type: "object", minProperties: 0, maxProperties: 0 },
    "",
    {},
  ],
  ["positive maximum", { type: "object", maxProperties: 3 }, "", {}],
  [
    "enum containing empty object",
    { type: "object", enum: [{ q: "x" }, {}] },
    "",
    {},
  ],
  ["empty object const", { type: "object", const: {} }, "", {}],
  [
    "closed object",
    {
      type: "object",
      additionalProperties: false,
      unevaluatedProperties: false,
    },
    "",
    {},
  ],
  [
    "vacuous property constraints",
    {
      type: "object",
      properties: { q: false },
      patternProperties: { ".*": false },
      propertyNames: false,
    },
    "",
    {},
  ],
  [
    "vacuous dependencies",
    {
      type: "object",
      dependentRequired: { a: ["b"] },
      dependentSchemas: { a: false },
      dependencies: { a: { required: ["b"] } },
    },
    "",
    {},
  ],
  [
    "constraints for other instance types",
    {
      type: "object",
      minItems: 1,
      contains: false,
      minLength: 1,
      minimum: 1,
    },
    "",
    {},
  ],
  [
    "annotated standard schema",
    {
      $schema: "https://json-schema.org/draft/2020-12/schema",
      type: "object",
      title: "Optional input",
      default: { q: "x" },
      $defs: { input: { required: ["q"] } },
    },
    "",
    {},
  ],
  ["explicit empty object", { type: "object" }, "{}", {}],
]) {
  test(`empty arguments emit empty input for a ${name}`, async (t) => {
    const h = await harness(
      t,
      completionStream([toolCallEvent(args), finishEvent]),
    );
    const parserUri = await compile("../src/sse-parser.ts");
    const provider = await import(
      await compile("../src/models.ts", {
        "@raycast/api": h.api,
        "./lib/omlx": h.libUri,
        "./sse-parser": parserUri,
      })
    );
    const parts = [];
    for await (const part of provider.streamCompletion(
      { id: "synthetic-model" },
      { messages: [], tools: { tool_under_test: { inputSchema: schema } } },
    ))
      parts.push(part);
    assert.deepEqual(parts, [
      {
        type: "tool-call",
        toolCallId: "call_1",
        toolName: "tool_under_test",
        input: expected,
      },
    ]);
  });
}

for (const [name, schema] of [
  [
    "required-input schema",
    { type: "object", required: ["q"], properties: { q: { type: "string" } } },
  ],
  ["composed schema", { anyOf: [{ type: "object" }] }],
  ["unknown tool", undefined],
  [
    "minProperties schema",
    { type: "object", minProperties: 1, properties: { q: { type: "string" } } },
  ],
  ["enum schema", { type: "object", enum: [{ q: "x" }] }],
  ["non-object enum", { type: "object", enum: [null, [], "{}"] }],
  ["empty enum", { type: "object", enum: [] }],
  ["nonempty const", { type: "object", const: { q: "x" } }],
  ["non-object const", { type: "object", const: [] }],
  [
    "conflicting safe enum and required",
    { type: "object", enum: [{}], required: ["q"] },
  ],
  [
    "conflicting safe const and bounds",
    { type: "object", const: {}, minProperties: 1 },
  ],
  ["not schema", { type: "object", not: { const: {} } }],
  [
    "safe but unsupported not schema",
    { type: "object", not: { type: "string" } },
  ],
  ["allOf schema", { type: "object", allOf: [{ required: [] }] }],
  ["oneOf schema", { type: "object", oneOf: [{ type: "object" }] }],
  ["reference schema", { type: "object", $ref: "#/$defs/input" }],
  ["dynamic reference schema", { type: "object", $dynamicRef: "#input" }],
  ["recursive reference schema", { type: "object", $recursiveRef: "#" }],
  ["unknown assertion", { type: "object", customRequired: ["q"] }],
  [
    "unknown dialect",
    { type: "object", $schema: "https://example.invalid/schema" },
  ],
  ["custom vocabulary", { type: "object", $vocabulary: {} }],
  ["non-object type", { type: "string" }],
  ["invalid type union", { type: ["object", "unknown"] }],
  ["invalid required", { type: "object", required: false }],
  ["negative minimum", { type: "object", minProperties: -1 }],
  ["negative maximum", { type: "object", maxProperties: -1 }],
  ["fractional maximum", { type: "object", maxProperties: 0.5 }],
  ["invalid maximum", { type: "object", maxProperties: "0" }],
  ["invalid enum", { type: "object", enum: {} }],
  ["invalid properties", { type: "object", properties: null }],
  ["non-plain schema", new Date(0)],
  ["inherited constraint", Object.create({ required: ["q"] })],
  [
    "conditional schema",
    { type: "object", if: { type: "object" }, then: { required: ["q"] } },
  ],
  ["standalone then schema", { type: "object", then: { required: ["q"] } }],
  ["standalone else schema", { type: "object", else: { required: ["q"] } }],
  [
    "invalid dependentRequired schema",
    { type: "object", dependentRequired: null },
  ],
]) {
  test(`empty arguments fail instead of fabricating input for a ${name}`, async (t) => {
    const h = await harness(
      t,
      name === "unknown tool"
        ? // Unknown tool: nothing offered, so any empty call is rejected.
          completionStream([
            toolCallEvent("").replace("tool_under_test", "unoffered_tool"),
            finishEvent,
          ])
        : completionStream([toolCallEvent(""), finishEvent]),
    );
    const parserUri = await compile("../src/sse-parser.ts");
    const provider = await import(
      await compile("../src/models.ts", {
        "@raycast/api": h.api,
        "./lib/omlx": h.libUri,
        "./sse-parser": parserUri,
      })
    );
    const parts = [];
    await assert.rejects(async () => {
      for await (const part of provider.streamCompletion(
        { id: "synthetic-model" },
        {
          messages: [],
          tools:
            name === "unknown tool"
              ? {}
              : { tool_under_test: { inputSchema: schema } },
        },
      ))
        parts.push(part);
    }, /requires input but received none/);
    assert.deepEqual(parts, []);
  });
}
