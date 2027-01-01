import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import test from "node:test";

registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier.endsWith(".js") && context.parentURL?.includes("/src/")) {
      return nextResolve(`${specifier.slice(0, -3)}.ts`, context);
    }
    return nextResolve(specifier, context);
  },
});
const { buildReasoningPageScript, startChatGPTReasoning } =
  await import("../src/lib/chatgpt-reasoning.ts");
const { buildPromptUrlRequests } = await import("../src/lib/prompt-urls.ts");

const VIVALDI = "com.vivaldi.Vivaldi";

function runner(
  statusesByCall: Record<string, string>[],
  existingTabIds = ["7"],
) {
  type Selection = { skip: string[]; claimed: string[]; claimsLeft: number };
  const calls: { pageScript: string; selection: Selection }[] = [];
  const run = async (
    bundleId: string,
    pageScript: string,
    selection: Selection,
  ) => {
    assert.equal(bundleId, VIVALDI);
    calls.push({ pageScript, selection });
    if (!pageScript) return { tabIds: existingTabIds, statuses: {} };
    return { tabIds: [], statuses: statusesByCall.shift() ?? {} };
  };
  return { calls, run };
}

test("skips automation when no ChatGPT tab is requested or opened", async () => {
  const grokOnly = buildPromptUrlRequests("hi", { grok: 1 });
  const send = await startChatGPTReasoning(grokOnly, "high", VIVALDI, () => {
    throw new Error("should not run");
  });
  assert.equal(await send(grokOnly), undefined);

  const requests = buildPromptUrlRequests("hi", { chatgpt: 1 });
  const { calls, run } = runner([]);
  const sendNone = await startChatGPTReasoning(requests, "high", VIVALDI, run);
  assert.equal(await sendNone([]), undefined);
  assert.equal(calls.length, 1);
});

test("sends only in tabs opened after the snapshot, at the chosen level", async () => {
  const prompt = 'Olá "x"\n</script>';
  const requests = buildPromptUrlRequests(prompt, { chatgpt: 2, claude: 1 });
  const { calls, run } = runner([
    { "8": "" },
    { "8": "pending", "9": "" },
    { "8": "sent", "9": "sent" },
  ]);
  const send = await startChatGPTReasoning(
    requests,
    "extra-high",
    VIVALDI,
    run,
  );
  const warning = await send(requests);

  assert.equal(warning, undefined);
  assert.equal(calls.length, 4);
  assert.equal(calls[0].pageScript, "");
  assert.ok(
    calls.slice(1).every(({ selection }) => selection.skip.join() === "7"),
  );
  assert.deepEqual(
    calls.slice(1).map(({ selection }) => selection.claimsLeft),
    [2, 2, 1],
  );
  assert.deepEqual(calls[3].selection.claimed, ["8"]);
  assert.ok(calls[1].pageScript.includes(JSON.stringify(prompt)));
  assert.ok(calls[1].pageScript.includes("const target = 4;"));
  assert.ok(calls[1].pageScript.includes('"max"'));
});

test("counts only opened ChatGPT tabs", async () => {
  const requests = buildPromptUrlRequests("hi", { chatgpt: 2 });
  const { run } = runner([{ "8": "sent" }]);
  const send = await startChatGPTReasoning(requests, "high", VIVALDI, run);
  assert.equal(await send([requests[0]]), undefined);
});

test("warns about the current level and about unsent tabs", async () => {
  const requests = buildPromptUrlRequests("hi", { chatgpt: 2 });
  const { run } = runner([{ "8": "sent-default", "9": "unsent" }]);
  const send = await startChatGPTReasoning(requests, "high", VIVALDI, run);
  const warning = (await send(requests)) ?? "";
  assert.match(warning, /sent 1\/2 tabs/);
  assert.match(warning, /current level/);
});

test("reports unsupported browsers, timeouts, and automation errors", async () => {
  const requests = buildPromptUrlRequests("hi", { chatgpt: 1 });
  const safari = await startChatGPTReasoning(
    requests,
    "high",
    "com.apple.Safari",
  );
  assert.match((await safari(requests)) ?? "", /Chrome, Vivaldi, Brave/);
  assert.equal(await safari([]), undefined);

  const { run } = runner([{ "8": "pending" }]);
  const timeout = await startChatGPTReasoning(
    requests,
    "high",
    VIVALDI,
    run,
    0,
  );
  assert.match((await timeout(requests)) ?? "", /sent 0\/1/);

  const failing = await startChatGPTReasoning(
    requests,
    "high",
    VIVALDI,
    async () => {
      throw new Error("Apple Events disabled");
    },
  );
  assert.match((await failing(requests)) ?? "", /Apple Events disabled/);
});

test("keeps a sent tab's result after the tab closes", async () => {
  const requests = buildPromptUrlRequests("hi", { chatgpt: 2 });
  const { run } = runner([{ "8": "sent", "9": "pending" }, { "9": "sent" }]);
  const send = await startChatGPTReasoning(requests, "high", VIVALDI, run);
  assert.equal(await send(requests), undefined);
});

test("page script is keyed by run and stops at the deadline", () => {
  const urls = ["https://chatgpt.com/?q=hi"];
  const first = buildReasoningPageScript("hi", urls, "high", "run-1", 123);
  assert.ok(first.includes('"run-1"'));
  assert.ok(first.includes("Date.now() < 123"));
  assert.ok(first.includes("!beforeDeadline() || !readySendButton()"));
  assert.ok(first.includes(JSON.stringify(urls)));
  assert.doesNotThrow(() => new Function(first));
  assert.notEqual(
    first,
    buildReasoningPageScript("hi", urls, "high", "run-2", 123),
  );
});

test("without a reasoning level, sends without opening the model picker", async () => {
  const url = "https://chatgpt.com/?q=hi";
  const script = buildReasoningPageScript(
    "hi",
    [url],
    undefined,
    "run-1",
    Date.now() + 10_000,
  );
  let clicks = 0;
  const button = { disabled: false, click: () => clicks++ };
  const input = {
    innerText: "hi",
    closest: () => ({ querySelector: () => button }),
  };
  const queried: string[] = [];
  const document = {
    querySelector: (selector: string) => {
      queried.push(selector);
      return selector === 'form [contenteditable="true"]' ? input : null;
    },
  };
  const performance = { getEntriesByType: () => [{ name: url }] };
  const run = new Function(
    "window",
    "document",
    "performance",
    `return ${script}`,
  ) as (...args: unknown[]) => string;
  const window = {};

  assert.equal(run(window, document, performance), "pending");
  await new Promise((resolve) => setTimeout(resolve, 0));
  assert.equal(run(window, document, performance), "sent");
  assert.equal(clicks, 1);
  assert.ok(!queried.some((selector) => selector.includes("reasoning")));
});

// A chatgpt.com composer whose reasoning slider has the given levels; menu
// labels are left out because the page script must not depend on them.
function fakeChatGPT(prompt: string, efforts: string[], start: number) {
  let open = false;
  let index = start;
  let clicks = 0;
  const sendButton = { disabled: false, click: () => clicks++ };
  const input = {
    innerText: prompt,
    closest: () => ({ querySelector: () => sendButton }),
  };
  const trigger = {
    focus() {},
    dispatchEvent: (event: { key: string }) => {
      if (event.key === "Enter") open = true;
    },
    getAttribute: () => efforts[index],
  };
  const slider = {
    focus() {},
    dispatchEvent: (event: { key: string }) => {
      if (event.key === "ArrowRight")
        index = Math.min(index + 1, efforts.length - 1);
      if (event.key === "ArrowLeft") index = Math.max(index - 1, 0);
    },
  };
  const value = {
    getAttribute: (name: string) =>
      String(
        {
          "aria-valuenow": index,
          "aria-valuemin": 0,
          "aria-valuemax": efforts.length - 1,
        }[name],
      ),
  };
  const document = {
    activeElement: {
      dispatchEvent: (event: { key: string }) => {
        if (event.key === "Escape") open = false;
      },
    },
    querySelector: (selector: string) =>
      ({
        'form [contenteditable="true"]': input,
        'form button[data-composer-navigation-target="reasoning"]': trigger,
        '[role="menu"] [data-reasoning-slider]': open ? slider : null,
        '[role="menu"] [data-reasoning-slider] [aria-valuenow]': open
          ? value
          : null,
      })[selector] ?? null,
  };
  return { document, level: () => index, clicks: () => clicks };
}

async function runPageScript(
  page: ReturnType<typeof fakeChatGPT>,
  effort: Parameters<typeof buildReasoningPageScript>[2],
) {
  const url = "https://chatgpt.com/?q=oi";
  const script = buildReasoningPageScript(
    "oi",
    [url],
    effort,
    "run-1",
    Date.now() + 20_000,
  );
  // Only the key matters to the fake page.
  const KeyboardEvent = function (_type: string, init: { key: string }) {
    return { key: init.key };
  };
  const run = new Function(
    "window",
    "document",
    "performance",
    "KeyboardEvent",
    `return ${script}`,
  ) as (...args: unknown[]) => string;
  const args = [
    {},
    page.document,
    { getEntriesByType: () => [{ name: url }] },
    KeyboardEvent,
  ];
  assert.equal(run(...args), "pending");
  for (let i = 0; i < 100 && run(...args) === "pending"; i++) {
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
  return run(...args);
}

const SLIDER = ["none", "medium", "high", "max", "medium"];

test("selects Instant and Pro by slider position, whatever the UI language", async () => {
  const instant = fakeChatGPT("oi", SLIDER, 3);
  assert.equal(await runPageScript(instant, "instant"), "sent");
  assert.equal(instant.level(), 0);
  assert.equal(instant.clicks(), 1);

  const pro = fakeChatGPT("oi", SLIDER, 1);
  assert.equal(await runPageScript(pro, "pro"), "sent");
  assert.equal(pro.level(), 4);
});

test("keeps the user's level when the slider lacks the chosen one", async () => {
  // Without Pro, and without Instant (so positions shift).
  const noPro = fakeChatGPT("oi", SLIDER.slice(0, 4), 2);
  assert.equal(await runPageScript(noPro, "pro"), "sent-default");
  assert.equal(noPro.level(), 2);

  const noInstant = fakeChatGPT("oi", SLIDER.slice(1), 0);
  assert.equal(await runPageScript(noInstant, "medium"), "sent-default");
  assert.equal(noInstant.level(), 0);
  assert.equal(noInstant.clicks(), 1);
});
