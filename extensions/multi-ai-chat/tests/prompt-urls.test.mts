import assert from "node:assert/strict";
import test from "node:test";
import {
  AI_SERVICES,
  buildPromptUrl,
  buildPromptUrlRequests,
  openPromptUrlRequests,
} from "../src/lib/prompt-urls.ts";

test("service catalog preserves the supported service order and endpoints", () => {
  assert.deepEqual(
    AI_SERVICES.map(({ id, name, url }) => ({ id, name, url })),
    [
      {
        id: "chatgpt",
        name: "ChatGPT",
        url: "https://chatgpt.com/",
      },
      {
        id: "claude",
        name: "Claude",
        url: "https://claude.ai/new",
      },
      { id: "grok", name: "Grok", url: "https://grok.com/" },
      {
        id: "perplexity",
        name: "Perplexity",
        url: "https://www.perplexity.ai/search",
      },
      {
        id: "gemini",
        name: "Gemini",
        url: "https://gemini.google.com/app",
      },
    ],
  );
});

test("builds each provider URL with the prompt in the q parameter", () => {
  const [chatgpt, claude, grok, perplexity, gemini] = AI_SERVICES.map(
    (service) => buildPromptUrl(service, "hello world"),
  );
  assert.deepEqual(
    [chatgpt, claude, perplexity],
    [
      "https://chatgpt.com/?q=hello+world",
      "https://claude.ai/new?q=hello+world",
      "https://www.perplexity.ai/search?q=hello+world",
    ],
  );
  // Grok and Gemini get the prompt typed in, so their URLs never carry it;
  // each tab gets a unique fragment instead.
  assert.match(grok, /^https:\/\/grok\.com\/#multi-ai-chat-[\da-f-]{36}$/);
  assert.match(
    gemini,
    /^https:\/\/gemini\.google\.com\/app#multi-ai-chat-[\da-f-]{36}$/,
  );
  assert.notEqual(gemini, buildPromptUrl(AI_SERVICES[4], "hello world"));
});

test("encodes reserved characters, unicode, and line breaks without truncation", () => {
  const prompt = "  A&B #1\nOlá 👋\t";

  for (const service of AI_SERVICES.filter(
    ({ id }) => id !== "gemini" && id !== "grok",
  )) {
    const url = new URL(buildPromptUrl(service, prompt));
    assert.equal(url.searchParams.get("q"), prompt);
  }
});

test("expands tab counts in canonical service order and skips disabled services", () => {
  const requests = buildPromptUrlRequests("compare", {
    perplexity: 2,
    chatgpt: 2,
    claude: 1,
    grok: 0,
  });

  assert.deepEqual(
    requests.map(({ service, tabNumber, url }) => ({
      service: service.id,
      tabNumber,
      url,
    })),
    [
      {
        service: "chatgpt",
        tabNumber: 1,
        url: "https://chatgpt.com/?q=compare",
      },
      {
        service: "chatgpt",
        tabNumber: 2,
        url: "https://chatgpt.com/?q=compare",
      },
      {
        service: "claude",
        tabNumber: 1,
        url: "https://claude.ai/new?q=compare",
      },
      {
        service: "perplexity",
        tabNumber: 1,
        url: "https://www.perplexity.ai/search?q=compare",
      },
      {
        service: "perplexity",
        tabNumber: 2,
        url: "https://www.perplexity.ai/search?q=compare",
      },
    ],
  );
});

test("ignores invalid tab counts outside the supported 0–5 range", () => {
  const requests = buildPromptUrlRequests("compare", {
    chatgpt: 6,
    claude: -1,
    grok: 1.5,
    perplexity: Number.NaN,
  });

  assert.deepEqual(requests, []);
});

test("opens requests sequentially, continues after failure, and aggregates results", async () => {
  const requests = buildPromptUrlRequests("compare", {
    chatgpt: 1,
    claude: 1,
    perplexity: 1,
  });
  const calls: [string, string?][] = [];
  let activeCalls = 0;
  let maximumActiveCalls = 0;

  const result = await openPromptUrlRequests(
    requests,
    "com.google.Chrome",
    async (...args: [string, string?]) => {
      calls.push(args);
      activeCalls++;
      maximumActiveCalls = Math.max(maximumActiveCalls, activeCalls);
      await new Promise<void>((resolve) => setImmediate(resolve));
      activeCalls--;

      if (args[0].startsWith("https://claude.ai/")) {
        throw new Error("open failed");
      }
    },
  );

  assert.equal(maximumActiveCalls, 1);
  assert.deepEqual(calls, [
    ["https://chatgpt.com/?q=compare", "com.google.Chrome"],
    ["https://claude.ai/new?q=compare", "com.google.Chrome"],
    ["https://www.perplexity.ai/search?q=compare", "com.google.Chrome"],
  ]);
  assert.deepEqual(result, {
    opened: [requests[0], requests[2]],
    total: 3,
    succeeded: 2,
    failed: 1,
    errors: ["Claude tab 1: open failed"],
  });
});

test("omits the application argument when using the system browser", async () => {
  const requests = buildPromptUrlRequests("compare", { perplexity: 1 });
  const calls: [string, string?][] = [];

  const result = await openPromptUrlRequests(
    requests,
    "",
    async (...args: [string, string?]) => {
      calls.push(args);
    },
  );

  assert.deepEqual(calls, [["https://www.perplexity.ai/search?q=compare"]]);
  assert.deepEqual(result, {
    opened: requests,
    total: 1,
    succeeded: 1,
    failed: 0,
    errors: [],
  });
});

test("adds ChatGPT model and temporary chat only to ChatGPT URLs", () => {
  const options = { model: "gpt-6-2-thinking", temporaryChat: true };
  const [chatgpt, claude] = AI_SERVICES.map(
    (service) => new URL(buildPromptUrl(service, "hi", options)),
  );
  assert.equal(chatgpt.searchParams.get("model"), "gpt-6-2-thinking");
  assert.equal(chatgpt.searchParams.get("temporary-chat"), "true");
  assert.equal(chatgpt.searchParams.get("q"), "hi");
  assert.equal(claude.search, "?q=hi");
  assert.equal(
    buildPromptUrl(AI_SERVICES[0], "hi"),
    "https://chatgpt.com/?q=hi",
  );
});
