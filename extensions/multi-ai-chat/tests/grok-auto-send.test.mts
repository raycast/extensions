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
const { buildPageScript, startGrokAutoSend } =
  await import("../src/lib/grok-auto-send.ts");
const { buildPromptUrlRequests } = await import("../src/lib/prompt-urls.ts");

const VIVALDI = "com.vivaldi.Vivaldi";

test("skips automation when no Grok tab was requested", async () => {
  const requests = buildPromptUrlRequests("hi", { chatgpt: 1 });
  const send = await startGrokAutoSend(requests, VIVALDI, async () => {
    throw new Error("should not run");
  });
  assert.equal(await send(requests), undefined);
});

test("confirms only Grok tabs opened after the snapshot, each once", async () => {
  const prompt = 'Olá "x"\n</script>';
  const requests = buildPromptUrlRequests(prompt, { grok: 2, claude: 1 });
  const calls: { script: string; selection: TabSelection }[] = [];
  const replies = [
    { tabIds: ["old"], statuses: {} },
    { tabIds: ["old", "a", "b"], statuses: { a: "sent" } },
    { tabIds: ["old", "a", "b"], statuses: { b: "sent" } },
  ];
  const runner: AutomationRunner = async (bundleId, script, selection) => {
    assert.equal(bundleId, VIVALDI);
    calls.push({ script, selection });
    return replies.shift() ?? { tabIds: [], statuses: {} };
  };

  const send = await startGrokAutoSend(requests, VIVALDI, runner);
  assert.equal(await send(requests), undefined);

  assert.equal(calls.length, 3);
  assert.equal(calls[0].script, "");
  assert.equal(calls[1].script, buildPageScript(prompt));
  assert.ok(calls[1].script.includes(JSON.stringify(prompt)));
  assert.deepEqual(calls[1].selection, {
    origin: "https://grok.com",
    skip: ["old"],
    claimed: [],
    claimsLeft: 2,
  });
  assert.deepEqual(calls[2].selection.claimed, ["a"]);
  assert.equal(calls[2].selection.claimsLeft, 1);
});

test("waits only for Grok tabs that actually opened", async () => {
  const requests = buildPromptUrlRequests("hi", { grok: 1, claude: 1 });
  let polls = 0;
  const send = await startGrokAutoSend(requests, VIVALDI, async (_, script) => {
    if (script) polls++;
    return { tabIds: [], statuses: {} };
  });
  const claudeOnly = requests.filter(({ service }) => service.id !== "grok");
  assert.equal(await send(claudeOnly), undefined);
  assert.equal(polls, 0);
});

test("reports unsupported browsers, timeouts, and automation errors", async () => {
  const requests = buildPromptUrlRequests("hi", { grok: 1 });
  const empty: AutomationRunner = async () => ({ tabIds: [], statuses: {} });

  const unsupported = await startGrokAutoSend(requests, "org.mozilla.firefox");
  assert.match((await unsupported(requests)) ?? "", /needs Chrome, Vivaldi/);

  const timedOut = await startGrokAutoSend(requests, VIVALDI, empty, 0);
  assert.match((await timedOut(requests)) ?? "", /confirmed 0\/1 tabs/);

  const denied = await startGrokAutoSend(requests, VIVALDI, async () => {
    throw new Error("JavaScript from Apple Events is turned off");
  });
  assert.match(
    (await denied(requests)) ?? "",
    /Grok auto-send failed: JavaScript from Apple Events/,
  );
});

test("uses the system default browser when no browser is selected", async () => {
  const requests = buildPromptUrlRequests("hi", { grok: 1 });
  const browsers: string[] = [];
  const send = await startGrokAutoSend(
    requests,
    "",
    async (bundleId, script) => {
      browsers.push(bundleId);
      return { tabIds: [], statuses: script ? { a: "sent" } : {} };
    },
    undefined,
    async () => "com.vivaldi.vivaldi",
  );
  assert.equal(await send(requests), undefined);
  assert.deepEqual(browsers, [VIVALDI, VIVALDI]);

  const safari = await startGrokAutoSend(
    requests,
    "",
    undefined,
    undefined,
    async () => "com.apple.safari",
  );
  assert.match((await safari(requests)) ?? "", /needs Chrome, Vivaldi/);
});
