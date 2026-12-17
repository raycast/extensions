import assert from "node:assert/strict";
import test from "node:test";
import {
  autoSendGrokPrompts,
  buildPageScript,
} from "../src/lib/grok-auto-send.ts";
import { buildPromptUrlRequests } from "../src/lib/prompt-urls.ts";

const VIVALDI = "com.vivaldi.Vivaldi";

test("skips automation when no Grok tab was opened", async () => {
  const requests = buildPromptUrlRequests("hi", { chatgpt: 1 });
  const warning = await autoSendGrokPrompts(requests, VIVALDI, async () => {
    throw new Error("should not run");
  });
  assert.equal(warning, undefined);
});

test("polls until every opened Grok tab is confirmed with the exact prompt", async () => {
  const prompt = 'Olá "x"\n</script>';
  const requests = buildPromptUrlRequests(prompt, { grok: 2, claude: 1 });
  const scripts: string[] = [];
  const results = [0, 1, 1];
  const warning = await autoSendGrokPrompts(
    requests,
    VIVALDI,
    async (bundleId, script) => {
      assert.equal(bundleId, VIVALDI);
      scripts.push(script);
      return results.shift() ?? 0;
    },
  );

  assert.equal(warning, undefined);
  assert.equal(scripts.length, 3);
  assert.equal(scripts[0], buildPageScript(prompt));
  assert.ok(scripts[0].includes(JSON.stringify(prompt)));
});

test("reports unsupported browsers, timeouts, and automation errors", async () => {
  const requests = buildPromptUrlRequests("hi", { grok: 1 });

  assert.match(
    (await autoSendGrokPrompts(requests, "org.mozilla.firefox")) ?? "",
    /needs Chrome, Vivaldi/,
  );
  assert.match(
    (await autoSendGrokPrompts(requests, VIVALDI, async () => 0, 0)) ?? "",
    /confirmed 0\/1 tabs/,
  );
  assert.match(
    (await autoSendGrokPrompts(requests, VIVALDI, async () => {
      throw new Error("JavaScript from Apple Events is turned off");
    })) ?? "",
    /Grok auto-send failed: JavaScript from Apple Events/,
  );
});

test("uses the system default browser when no browser is selected", async () => {
  const requests = buildPromptUrlRequests("hi", { grok: 1 });
  const browsers: string[] = [];
  const warning = await autoSendGrokPrompts(
    requests,
    "",
    async (bundleId) => {
      browsers.push(bundleId);
      return 1;
    },
    undefined,
    async () => "com.vivaldi.vivaldi",
  );

  assert.equal(warning, undefined);
  assert.deepEqual(browsers, [VIVALDI]);
  assert.match(
    (await autoSendGrokPrompts(
      requests,
      "",
      async () => 1,
      undefined,
      async () => "com.apple.safari",
    )) ?? "",
    /needs Chrome, Vivaldi/,
  );
});
