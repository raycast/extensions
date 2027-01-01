import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import test from "node:test";
import type {
  AutomationRunner,
  TabSelection,
} from "../src/lib/tab-automation.ts";

registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier.endsWith(".js") && context.parentURL?.includes("/src/")) {
      return nextResolve(`${specifier.slice(0, -3)}.ts`, context);
    }
    return nextResolve(specifier, context);
  },
});
const { startGrokTyping } = await import("../src/lib/grok-typing.ts");
const { buildPromptUrlRequests } = await import("../src/lib/prompt-urls.ts");

const VIVALDI = "com.vivaldi.Vivaldi";
const PROMPT = 'Olá "x"\n</script>\n- item';

function runner(statusesByCall: Record<string, string>[]) {
  const calls: { script: string; selection: TabSelection }[] = [];
  const run: AutomationRunner = async (bundleId, script, selection) => {
    assert.equal(bundleId, VIVALDI);
    calls.push({ script, selection });
    if (!script) return { tabIds: ["old"], statuses: {} };
    return { tabIds: [], statuses: statusesByCall.shift() ?? {} };
  };
  return { calls, run };
}

function clipboard() {
  const copied: string[] = [];
  return { copied, copy: async (text: string) => void copied.push(text) };
}

test("skips automation when no Grok tab was requested", async () => {
  const requests = buildPromptUrlRequests("hi", { chatgpt: 1 });
  const type = await startGrokTyping(requests, "hi", true, VIVALDI, () => {
    throw new Error("should not run");
  });
  assert.equal(await type(requests), undefined);
});

test("types and sends the prompt only in the Grok tabs it opened", async () => {
  const requests = buildPromptUrlRequests(PROMPT, { grok: 2, claude: 1 });
  const { calls, run } = runner([
    { a: "pending" },
    { a: "sent", b: "pending" },
    { b: "sent" },
  ]);
  const { copied, copy } = clipboard();
  const type = await startGrokTyping(
    requests,
    PROMPT,
    true,
    VIVALDI,
    run,
    undefined,
    undefined,
    copy,
  );
  assert.equal(await type(requests), undefined);
  assert.deepEqual(copied, []);

  const { script, selection } = calls[1];
  assert.deepEqual(selection, {
    origin: "https://grok.com",
    skip: ["old"],
    claimed: [],
    claimsLeft: 2,
  });
  assert.ok(script.includes(JSON.stringify(PROMPT)));
  for (const { url, service } of requests) {
    assert.equal(script.includes(url), service.id === "grok");
  }
  assert.ok(script.includes("if (!true)"));
  assert.deepEqual(calls[2].selection.claimed, ["a"]);
  assert.equal(calls.length, 4);
});

test("only types the prompt when auto-send is off", async () => {
  const requests = buildPromptUrlRequests(PROMPT, { grok: 1 });
  const { calls, run } = runner([{ a: "typed" }]);
  const type = await startGrokTyping(requests, PROMPT, false, VIVALDI, run);
  assert.equal(await type(requests), undefined);
  assert.ok(calls[1].script.includes("if (!false)"));
});

test("copies the prompt when tabs can't be typed in", async () => {
  const requests = buildPromptUrlRequests(PROMPT, { grok: 2 });

  const partial = clipboard();
  const timedOut = await startGrokTyping(
    requests,
    PROMPT,
    true,
    VIVALDI,
    runner([{ a: "sent" }, { b: "failed" }]).run,
    0,
    undefined,
    partial.copy,
  );
  assert.match((await timedOut(requests)) ?? "", /1\/2 tabs.*copied/);
  assert.deepEqual(partial.copied, [PROMPT]);

  const unsupported = clipboard();
  const firefox = await startGrokTyping(
    requests,
    PROMPT,
    true,
    "org.mozilla.firefox",
    undefined,
    undefined,
    undefined,
    unsupported.copy,
  );
  assert.match((await firefox(requests)) ?? "", /needs Chrome.*copied/);
  assert.deepEqual(unsupported.copied, [PROMPT]);
  // Nothing to paste when no Grok tab opened.
  assert.equal(await firefox([]), undefined);

  const denied = await startGrokTyping(
    requests,
    PROMPT,
    true,
    VIVALDI,
    async () => {
      throw new Error("JavaScript from Apple Events is turned off");
    },
    undefined,
    undefined,
    async () => {
      throw new Error("clipboard busy");
    },
  );
  assert.match(
    (await denied(requests)) ?? "",
    /Apple Events is turned off.*Copying it failed too \(clipboard busy\)/,
  );
});

test("polls once more when a poll ends after the deadline", async () => {
  const requests = buildPromptUrlRequests(PROMPT, { grok: 1 });
  // The first poll starts before the deadline and returns after it, so a
  // click that landed while it ran must still be read.
  const polls = [{ a: "pending" }, { a: "sent" }];
  const { copied, copy } = clipboard();
  const type = await startGrokTyping(
    requests,
    PROMPT,
    true,
    VIVALDI,
    async (_bundleId, script) => {
      if (!script) return { tabIds: [], statuses: {} };
      await new Promise((resolve) => setTimeout(resolve, 100));
      return { tabIds: [], statuses: polls.shift() ?? {} };
    },
    50,
    undefined,
    copy,
  );
  assert.equal(await type(requests), undefined);
  assert.deepEqual(copied, []);
});

test("targets only new Ardia tabs and preserves their string IDs", async () => {
  const requests = buildPromptUrlRequests(PROMPT, { grok: 1 });
  const { copied, copy } = clipboard();
  const old = "A3BCCDEC-F0C1-4EBD-8277-782CAE11DC7A";
  const type = await startGrokTyping(
    requests,
    PROMPT,
    true,
    "com.ardia.browser",
    async (browser, script, selection) => {
      assert.equal(browser, "com.ardia.browser");
      if (!script) return { tabIds: [old], statuses: {} };
      assert.deepEqual(selection.skip, [old]);
      return { tabIds: [], statuses: { "new-tab": "sent" } };
    },
    undefined,
    undefined,
    copy,
  );
  assert.equal(await type(requests), undefined);
  assert.deepEqual(copied, []);
});

test("uses the system default browser when no browser is selected", async () => {
  const requests = buildPromptUrlRequests("hi", { grok: 1 });
  const browsers: string[] = [];
  const type = await startGrokTyping(
    requests,
    "hi",
    true,
    "",
    async (bundleId, script) => {
      browsers.push(bundleId);
      return { tabIds: [], statuses: script ? { a: "sent" } : {} };
    },
    undefined,
    async () => "com.vivaldi.vivaldi",
  );
  assert.equal(await type(requests), undefined);
  assert.deepEqual(browsers, [VIVALDI, VIVALDI]);

  const { copied, copy } = clipboard();
  const safari = await startGrokTyping(
    requests,
    "hi",
    true,
    "",
    undefined,
    undefined,
    async () => "com.apple.safari",
    copy,
  );
  assert.match((await safari(requests)) ?? "", /needs Chrome, Vivaldi/);
  assert.deepEqual(copied, ["hi"]);
});
