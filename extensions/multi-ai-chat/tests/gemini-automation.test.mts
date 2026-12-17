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
const { buildGeminiPageScript, startGeminiPrompts } =
  await import("../src/lib/gemini-automation.ts");
const { buildPromptUrlRequests } = await import("../src/lib/prompt-urls.ts");

const VIVALDI = "com.vivaldi.Vivaldi";

function runner(
  statusesByCall: Record<string, string>[],
  existingTabIds = ["7"],
) {
  type Selection = {
    origin: string;
    skip: string[];
    claimed: string[];
    claimsLeft: number;
  };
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

test("skips automation when no Gemini tab is requested or opened", async () => {
  const grokOnly = buildPromptUrlRequests("hi", { grok: 1 });
  const send = await startGeminiPrompts(
    grokOnly,
    "hi",
    undefined,
    VIVALDI,
    () => {
      throw new Error("should not run");
    },
  );
  assert.equal(await send(grokOnly), undefined);

  const requests = buildPromptUrlRequests("hi", { gemini: 1 });
  const { calls, run } = runner([]);
  const sendNone = await startGeminiPrompts(
    requests,
    "hi",
    undefined,
    VIVALDI,
    run,
  );
  assert.equal(await sendNone([]), undefined);
  assert.equal(calls.length, 1);
});

test("sends only in Gemini tabs opened after the snapshot", async () => {
  const prompt = 'Olá "x"\n</script>';
  const requests = buildPromptUrlRequests(prompt, { gemini: 2, claude: 1 });
  const { calls, run } = runner([
    { "8": "" },
    { "8": "pending", "9": "" },
    { "8": "sent", "9": "sent" },
  ]);
  const send = await startGeminiPrompts(
    requests,
    prompt,
    { deepResearch: true },
    VIVALDI,
    run,
    60_000,
  );

  assert.equal(await send(requests), undefined);
  assert.ok(
    calls.every(
      ({ selection }) => selection.origin === "https://gemini.google.com",
    ),
  );
  assert.ok(
    calls.slice(1).every(({ selection }) => selection.skip.join() === "7"),
  );
  assert.deepEqual(
    calls.slice(1).map(({ selection }) => selection.claimsLeft),
    [2, 2, 1],
  );
  const pageScript = calls[1].pageScript;
  assert.ok(pageScript.includes(JSON.stringify(prompt)));
  assert.ok(pageScript.includes("if (true)"));
  const geminiUrls = requests
    .filter(({ service }) => service.id === "gemini")
    .map(({ url }) => url);
  assert.equal(new Set(geminiUrls).size, 2);
  assert.ok(pageScript.includes(JSON.stringify(geminiUrls)));
});

test("warns when Deep research can't be turned on or tabs stay unsent", async () => {
  const requests = buildPromptUrlRequests("hi", { gemini: 2 });
  const { run } = runner([{ "8": "no-research", "9": "unsent" }]);
  const send = await startGeminiPrompts(
    requests,
    "hi",
    { deepResearch: true },
    VIVALDI,
    run,
    60_000,
  );

  assert.equal(
    await send(requests),
    "Gemini sent 0/2 tabs; send the rest manually. Couldn't turn on Gemini Deep research; the prompt was left unsent.",
  );
});

test("gives up after the timeout and reports unsent tabs", async () => {
  const requests = buildPromptUrlRequests("hi", { gemini: 1 });
  const { run } = runner([]);
  const send = await startGeminiPrompts(
    requests,
    "hi",
    undefined,
    VIVALDI,
    run,
    0,
  );

  assert.equal(
    await send(requests),
    "Gemini sent 0/1 tabs; send the rest manually.",
  );
});

test("warns instead of automating unsupported browsers", async () => {
  const requests = buildPromptUrlRequests("hi", { gemini: 1 });
  const send = await startGeminiPrompts(
    requests,
    "hi",
    undefined,
    "com.apple.Safari",
    () => {
      throw new Error("should not run");
    },
  );

  assert.match((await send(requests)) ?? "", /needs Chrome, Vivaldi/);
  assert.equal(await send([]), undefined);
});

test("page script leaves Deep research off unless requested", () => {
  const script = buildGeminiPageScript(
    "hi",
    ["https://gemini.google.com/app"],
    false,
    "run",
    1,
  );
  assert.ok(script.includes("if (false)"));
});
