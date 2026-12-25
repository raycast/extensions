const { test } = require("node:test");
const assert = require("node:assert/strict");
const http = require("node:http");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { launch, available } = require("./raycast-harness.cjs");
const { CATALOG_STORAGE_KEY } = require("../src/utils/model-catalog.ts");
const { version: codexVersion } = require("../codex-runtime.json");

const native = {
  skip: available ? false : "Raycast desktop JavaScript runtime is not installed",
  timeout: 20000,
};
const body = (tree) => tree.navigationStack.body;
const actions = (tree) => tree.actions?.sections.flatMap((section) => section.items) || [];
const page = (title) => (tree) => body(tree).navigationTitle === title && !body(tree).isLoading;
const field = (tree, id) => body(tree).items?.find((item) => item.id === id);
const value = (tree, id) => field(tree, id)?.value?.value;
let eventCount = 0;

async function change(app, id, next) {
  const target = field(app.tree, id);
  assert.ok(target, `field ${id} exists`);
  await app.callback(target.onChange, { value: next, eventCount: ++eventCount });
  await app.waitFor((tree) => value(tree, id) === next, `field ${id}=${next}`);
}

async function action(app, title, data) {
  const item = await app.waitFor((tree) => actions(tree).find((item) => item.title === title), title);
  await app.callback(item.onAction, data);
}

async function provider(t, { modelListDelay = 0, rejectReasoning = false } = {}) {
  const requests = [];
  const server = http.createServer(async (req, res) => {
    res.setHeader("Content-Type", "application/json");
    if (req.method === "GET" && req.url === "/v1/models") {
      if (modelListDelay) await new Promise((resolve) => setTimeout(resolve, modelListDelay));
      res.end(
        JSON.stringify({
          data: [
            { id: "gpt-6-astra", object: "model" },
            { id: "gpt-6-sol", object: "model" },
            { id: "gpt-6-luna", object: "model" },
            { id: "gpt-5-nano", object: "model" },
          ],
        }),
      );
      return;
    }
    let raw = "";
    for await (const chunk of req) raw += chunk;
    const body = JSON.parse(raw);
    requests.push({ path: req.url, body });
    if (rejectReasoning && body.reasoning) {
      res.statusCode = 400;
      res.end(JSON.stringify({ error: { message: "Unsupported parameter: reasoning.effort" } }));
      return;
    }
    if (req.url.includes("/chat/completions")) {
      res.end(
        JSON.stringify({
          id: "chatcmpl_fixture",
          object: "chat.completion",
          choices: [{ index: 0, message: { role: "assistant", content: "Fixture answer" }, finish_reason: "stop" }],
        }),
      );
      return;
    }
    res.end(
      JSON.stringify({
        id: "resp_fixture",
        object: "response",
        status: "completed",
        output: [
          {
            type: "message",
            role: "assistant",
            content: [{ type: "output_text", text: "Fixture answer", annotations: [] }],
          },
        ],
      }),
    );
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  t.after(() => new Promise((resolve) => server.close(resolve)));
  return { requests, prefs: { useApiEndpoint: true, apiEndpoint: `http://127.0.0.1:${server.address().port}/v1` } };
}

test("stored models keep their selected model ID", native, async (t) => {
  const old = { id: "default", name: "Default", option: "gpt-4o", prompt: "Help", temperature: "1" };
  const app = await launch("model", { models: JSON.stringify({ default: old }) });
  t.after(app.close);
  await app.waitFor(page("Models"));
  const catalog = JSON.parse(app.storage.get(CATALOG_STORAGE_KEY));
  assert.equal(catalog.models.default.option, "gpt-4o");
});

test("model picker lists every available provider model", native, async (t) => {
  const api = await provider(t);
  const app = await launch("model", {}, api.prefs);
  t.after(app.close);
  await app.waitFor(page("Models"));
  await action(app, "Create Model");
  await app.waitFor(page("Create Model"));
  const modelField = await app.waitFor(
    (tree) =>
      field(tree, "option-available")?.menu?.sections?.some((section) =>
        section.items.some((item) => item.id === "gpt-5-nano"),
      ) && field(tree, "option-available"),
  );
  const options = modelField.menu.sections.flatMap((section) => section.items).map((item) => item.id);
  assert.deepEqual(options, ["gpt-6-astra", "gpt-6-sol", "gpt-6-luna", "gpt-5-nano"]);
});

test("Ask uses GPT-6 Luna and the Responses API", native, async (t) => {
  const api = await provider(t);
  const app = await launch("ask", {}, {}, { openAiBaseUrl: api.prefs.apiEndpoint });
  t.after(app.close);
  await app.waitFor(page("Ask"));
  await app.callback(body(app.tree).onSearchTextChange, { value: "Hello", eventCount: 1 });
  await action(app, "Get Answer");
  await app.waitFor((tree) => body(tree).kind === "List" && JSON.stringify(tree).includes("Fixture answer"));
  assert.equal(api.requests.length, 1);
  assert.equal(api.requests[0].path, "/v1/responses");
  assert.equal(api.requests[0].body.model, "gpt-6-luna");
  assert.equal(api.requests[0].body.temperature, undefined);
});

test("Ask retries without a saved reasoning effort the Responses API rejects", native, async (t) => {
  const api = await provider(t, { rejectReasoning: true });
  const model = {
    id: "default",
    name: "Default",
    option: "gpt-6-luna",
    prompt: "Help",
    temperature: "1",
    enableReasoningEffortChange: true,
    reasoningEffort: "high",
  };
  const app = await launch(
    "ask",
    { models: JSON.stringify({ default: model }) },
    {},
    { openAiBaseUrl: api.prefs.apiEndpoint },
  );
  t.after(app.close);
  await app.waitFor(page("Ask"));
  await app.callback(body(app.tree).onSearchTextChange, { value: "Hello", eventCount: 1 });
  await action(app, "Get Answer");
  await app.waitFor((tree) => JSON.stringify(tree).includes("Fixture answer"));
  assert.deepEqual(
    api.requests.map(({ body }) => body.reasoning),
    [{ effort: "high" }, undefined],
  );
});

test("global reasoning effort applies to Responses API requests without a model override", native, async (t) => {
  const api = await provider(t);
  const app = await launch("ask", {}, { reasoningEffort: "low" }, { openAiBaseUrl: api.prefs.apiEndpoint });
  t.after(app.close);
  await app.waitFor(page("Ask"));
  await app.callback(body(app.tree).onSearchTextChange, { value: "Hello", eventCount: ++eventCount });
  await action(app, "Get Answer");
  await app.waitFor((tree) => JSON.stringify(tree).includes("Fixture answer"));
  assert.equal(api.requests.length, 1);
  assert.equal(api.requests[0].path, "/v1/responses");
  assert.deepEqual(api.requests[0].body.reasoning, { effort: "low" });
});

test(
  "global reasoning effort applies to custom endpoint Chat Completions and none stays omitted",
  native,
  async (t) => {
    const api = await provider(t);
    for (const [reasoningEffort, expected] of [
      ["minimal", "minimal"],
      ["xhigh", "xhigh"],
      ["none", undefined],
    ]) {
      const app = await launch("ask", {}, { ...api.prefs, reasoningEffort });
      try {
        await app.waitFor(page("Ask"));
        await app.callback(body(app.tree).onSearchTextChange, { value: "Hello", eventCount: ++eventCount });
        await action(app, "Get Answer");
        await app.waitFor((tree) => JSON.stringify(tree).includes("Fixture answer"));
        const request = api.requests.at(-1);
        assert.equal(request.path, "/v1/chat/completions");
        assert.equal(request.body.reasoning_effort, expected, "reasoning_effort for global " + reasoningEffort);
      } finally {
        await app.close();
      }
    }
  },
);

test("a model reasoning override wins over the global setting on Responses and Chat Completions", native, async (t) => {
  const api = await provider(t);
  const overrideModel = {
    id: "default",
    name: "Default",
    option: "gpt-6-luna",
    prompt: "Help",
    temperature: "1",
    enableReasoningEffortChange: true,
    reasoningEffort: "high",
  };
  const storage = { models: JSON.stringify({ default: overrideModel }) };
  const responsesApp = await launch(
    "ask",
    storage,
    { reasoningEffort: "low" },
    { openAiBaseUrl: api.prefs.apiEndpoint },
  );
  try {
    await responsesApp.waitFor(page("Ask"));
    await responsesApp.callback(body(responsesApp.tree).onSearchTextChange, {
      value: "Hello",
      eventCount: ++eventCount,
    });
    await action(responsesApp, "Get Answer");
    await responsesApp.waitFor((tree) => JSON.stringify(tree).includes("Fixture answer"));
    assert.equal(api.requests[0].path, "/v1/responses");
    assert.deepEqual(api.requests[0].body.reasoning, { effort: "high" });
  } finally {
    await responsesApp.close();
  }
  const completionsApp = await launch("ask", storage, { ...api.prefs, reasoningEffort: "low" });
  try {
    await completionsApp.waitFor(page("Ask"));
    await completionsApp.callback(body(completionsApp.tree).onSearchTextChange, {
      value: "Hello",
      eventCount: ++eventCount,
    });
    await action(completionsApp, "Get Answer");
    await completionsApp.waitFor((tree) => JSON.stringify(tree).includes("Fixture answer"));
    assert.equal(api.requests[1].path, "/v1/chat/completions");
    assert.equal(api.requests[1].body.reasoning_effort, "high");
  } finally {
    await completionsApp.close();
  }
});

test("global reasoning effort none leaves Responses requests without a reasoning setting", native, async (t) => {
  const api = await provider(t);
  const app = await launch("ask", {}, { reasoningEffort: "none" }, { openAiBaseUrl: api.prefs.apiEndpoint });
  t.after(app.close);
  await app.waitFor(page("Ask"));
  await app.callback(body(app.tree).onSearchTextChange, { value: "Hello", eventCount: ++eventCount });
  await action(app, "Get Answer");
  await app.waitFor((tree) => JSON.stringify(tree).includes("Fixture answer"));
  assert.equal(api.requests.length, 1);
  assert.equal(api.requests[0].path, "/v1/responses");
  assert.equal("reasoning" in api.requests[0].body, false);
});

test("an explicit model override to none is not replaced by the global effort", native, async (t) => {
  const api = await provider(t);
  const noneModel = {
    id: "default",
    name: "Default",
    option: "gpt-6-luna",
    prompt: "Help",
    temperature: "1",
    enableReasoningEffortChange: true,
    reasoningEffort: "none",
  };
  const storage = { models: JSON.stringify({ default: noneModel }) };
  const responsesApp = await launch(
    "ask",
    storage,
    { reasoningEffort: "high" },
    { openAiBaseUrl: api.prefs.apiEndpoint },
  );
  try {
    await responsesApp.waitFor(page("Ask"));
    await responsesApp.callback(body(responsesApp.tree).onSearchTextChange, {
      value: "Hello",
      eventCount: ++eventCount,
    });
    await action(responsesApp, "Get Answer");
    await responsesApp.waitFor((tree) => JSON.stringify(tree).includes("Fixture answer"));
    assert.equal(api.requests[0].path, "/v1/responses");
    assert.deepEqual(api.requests[0].body.reasoning, { effort: "none" });
  } finally {
    await responsesApp.close();
  }
  const completionsApp = await launch("ask", storage, { ...api.prefs, reasoningEffort: "high" });
  try {
    await completionsApp.waitFor(page("Ask"));
    await completionsApp.callback(body(completionsApp.tree).onSearchTextChange, {
      value: "Hello",
      eventCount: ++eventCount,
    });
    await action(completionsApp, "Get Answer");
    await completionsApp.waitFor((tree) => JSON.stringify(tree).includes("Fixture answer"));
    assert.equal(api.requests[1].path, "/v1/chat/completions");
    assert.equal(api.requests[1].body.reasoning_effort, undefined);
  } finally {
    await completionsApp.close();
  }
});

test("the model form shows the global reasoning effort fallback and offers every effort", native, async (t) => {
  const app = await launch("model", {}, { reasoningEffort: "medium" });
  t.after(app.close);
  await app.waitFor(page("Models"));
  await action(app, "Create Model");
  await app.waitFor(page("Create Model"));
  assert.equal(value(app.tree, "enableReasoningEffortChange"), false);
  assert.match(field(app.tree, "enableReasoningEffortChange").info, /global Reasoning Effort setting \(medium\)/);
  await change(app, "enableReasoningEffortChange", true);
  assert.equal(value(app.tree, "reasoningEffort"), "medium");
  assert.deepEqual(
    field(app.tree, "reasoningEffort")
      .menu.sections.flatMap((section) => section.items)
      .map((item) => item.id),
    ["none", "minimal", "low", "medium", "high", "xhigh", "max"],
  );
  assert.match(field(app.tree, "enableReasoningEffortChange").info, /Customizes reasoning effort/);
});

test("Ask keeps a remembered provider model while discovery is delayed", native, async (t) => {
  const api = await provider(t, { modelListDelay: 250 });
  const app = await launch("ask", {}, api.prefs, { initialCache: { select_model: "gpt-6-sol" } });
  t.after(app.close);
  await app.waitFor(page("Ask"));
  await app.callback(body(app.tree).onSearchTextChange, { value: "Hello", eventCount: 1 });
  await action(app, "Get Answer");
  await app.waitFor((tree) => JSON.stringify(tree).includes("Fixture answer"));
  assert.equal(api.requests[0].path, "/v1/chat/completions");
  assert.equal(api.requests[0].body.model, "gpt-6-sol");
});

test("Azure Ask keeps the Chat Completions endpoint", native, async (t) => {
  const api = await provider(t);
  const azureEndpoint = api.prefs.apiEndpoint.replace(/\/v1$/, "");
  const app = await launch(
    "ask",
    {},
    {
      ...api.prefs,
      useAzure: true,
      azureEndpoint,
      azureDeployment: "test-deployment",
    },
  );
  t.after(app.close);
  await app.waitFor(page("Ask"));
  await app.callback(body(app.tree).onSearchTextChange, { value: "Hello", eventCount: 1 });
  await action(app, "Get Answer");
  await app.waitFor((tree) => body(tree).kind === "List" && JSON.stringify(tree).includes("Fixture answer"));
  assert.match(api.requests[0].path, /\/openai\/deployments\/test-deployment\/chat\/completions/);
  assert.equal(api.requests[0].body.model, "test-deployment");
});

test("Azure image command uses Chat Completions with image input", native, async (t) => {
  const api = await provider(t);
  const imagePath = path.join(os.tmpdir(), `raycast-chatgpt-image-${process.pid}.png`);
  fs.writeFileSync(
    imagePath,
    Buffer.from(
      "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9Y9KjXcAAAAASUVORK5CYII=",
      "base64",
    ),
  );
  t.after(() => fs.rmSync(imagePath, { force: true }));
  const app = await launch(
    "ask-clipboard-image",
    {},
    {
      ...api.prefs,
      useAzure: true,
      azureEndpoint: api.prefs.apiEndpoint.replace(/\/v1$/, ""),
      azureDeployment: "test-deployment",
    },
    { clipboardFile: imagePath },
  );
  t.after(app.close);
  await app.waitFor((tree) => body(tree)?.kind === "Detail" && body(tree).markdown?.includes("Fixture answer"));
  assert.match(api.requests[0].path, /\/openai\/deployments\/test-deployment\/chat\/completions/);
  assert.match(JSON.stringify(api.requests[0].body.messages), /image_url/);
});

test("AI Commands send selected text through GPT-6 Responses", native, async (t) => {
  const api = await provider(t);
  const app = await launch("search-ai-command", {}, {}, { openAiBaseUrl: api.prefs.apiEndpoint });
  t.after(app.close);
  await app.waitFor((tree) => body(tree).kind === "List" && !body(tree).isLoading);
  const item = await app.waitFor((tree) =>
    body(tree)
      .sections.flatMap((section) => section.items)
      .find((item) => item.title === "Fix Spelling and Grammar"),
  );
  await app.callback(body(app.tree).onSelectionChange, { value: item.id, eventCount: 1 });
  await action(app, "Open AI Command");
  await app.waitFor((tree) => body(tree).kind === "Detail" && body(tree).markdown?.includes("Fixture answer"));
  assert.equal(api.requests[0].path, "/v1/responses");
  assert.equal(api.requests[0].body.model, "gpt-6-luna");
  assert.match(JSON.stringify(api.requests[0].body.input), /Text to rewrite/);
});

test("AI Commands with nothing selected explain what to do and skip the model request", native, async (t) => {
  const api = await provider(t);
  const app = await launch("search-ai-command", {}, api.prefs, {
    selectedText: null,
    launchContext: { commandId: "default-fix-spelling-and-grammar" },
  });
  t.after(app.close);
  await app.waitFor((tree) => body(tree)?.markdown?.includes("Select the text you want to use"));
  assert.equal(app.methods.filter(({ method }) => method === "getSelectedText").length, 1);
  assert.equal(
    app.methods.some(({ method }) => method === "getFrontmostApplication"),
    false,
  );
  assert.equal(api.requests.length, 0);
});

test("AI Commands report oversized Codex messages without exhausting the worker heap", native, async (t) => {
  if (process.platform !== "darwin") return t.skip("macOS runtime fixture");
  const supportDirectory = fs.mkdtempSync(path.join(os.tmpdir(), "raycast-codex-rpc-"));
  t.after(() => fs.rmSync(supportDirectory, { recursive: true, force: true }));
  const target = process.arch === "arm64" ? "aarch64-apple-darwin" : "x86_64-apple-darwin";
  const binary = path.join(supportDirectory, "codex-runtime", codexVersion, target, "vendor", target, "bin", "codex");
  fs.mkdirSync(path.dirname(binary), { recursive: true });
  fs.writeFileSync(binary, '#!/bin/sh\nhead -c 5242880 /dev/zero | tr "\\000" x\n', { mode: 0o755 });
  const app = await launch("search-ai-command", {}, { apiKey: "" }, { supportDirectory });
  t.after(app.close);
  await app.waitFor((tree) => JSON.stringify(tree).includes("Codex returned a response too large for Raycast"));
});

test("AI Commands list verifies sign-in without starting the Codex app server", native, async (t) => {
  if (process.platform !== "darwin") return t.skip("macOS runtime fixture");
  const supportDirectory = fs.mkdtempSync(path.join(os.tmpdir(), "raycast-codex-login-status-"));
  t.after(() => fs.rmSync(supportDirectory, { recursive: true, force: true }));
  const target = process.arch === "arm64" ? "aarch64-apple-darwin" : "x86_64-apple-darwin";
  const binary = path.join(supportDirectory, "codex-runtime", codexVersion, target, "vendor", target, "bin", "codex");
  fs.mkdirSync(path.dirname(binary), { recursive: true });
  fs.writeFileSync(binary, '#!/bin/sh\n[ "$1 $2" = "login status" ] || exit 2\necho "Logged in using ChatGPT" >&2\n', {
    mode: 0o755,
  });
  const app = await launch("search-ai-command", {}, { apiKey: "" }, { supportDirectory });
  t.after(app.close);
  await app.waitFor((tree) => JSON.stringify(tree).includes("Fix Spelling and Grammar"));
});

test("unauthenticated Models hides catalog while checking sign-in", native, async (t) => {
  const codexHome = fs.mkdtempSync(path.join(os.tmpdir(), "raycast-codex-logged-out-"));
  t.after(() => fs.rmSync(codexHome, { recursive: true, force: true }));
  const app = await launch("model", {}, { apiKey: "" }, { env: { CODEX_HOME: codexHome } });
  t.after(app.close);
  await app.waitFor((tree) => body(tree)?.isLoading === true);
  assert.ok(!app.storage.has(CATALOG_STORAGE_KEY));
});

test("unauthenticated image command hides image content while checking sign-in", native, async (t) => {
  const codexHome = fs.mkdtempSync(path.join(os.tmpdir(), "raycast-image-logged-out-"));
  t.after(() => fs.rmSync(codexHome, { recursive: true, force: true }));
  const app = await launch("ask-clipboard-image", {}, { apiKey: "" }, { env: { CODEX_HOME: codexHome } });
  t.after(app.close);
  await app.waitFor((tree) => body(tree)?.isLoading === true);
  assert.ok(!app.methods.some(({ method }) => method === "clipboardRead"));
});
