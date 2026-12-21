import test, { beforeEach } from "node:test";
import assert from "node:assert/strict";
import { registerHooks, createRequire } from "node:module";

// Exercise the real command/tool and API request code with only the launcher and network mocked.
const fixture = new URL("./fixtures/raycast.cjs", import.meta.url).href;
registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier === "@raycast/api" || specifier === "@raycast/utils") {
      return { url: fixture, shortCircuit: true };
    }
    return nextResolve(specifier, context);
  },
});
const { state } = createRequire(import.meta.url)("./fixtures/raycast.cjs");
const load = createRequire(import.meta.url);
const { default: humanize } = load("../tools/humanize-text.ts");
const { runOnSelection } = load("../utils/selection-action.ts");
const { api } = load("../api.ts");
const requests: Array<{ path: string; body: Record<string, unknown> }> = [];
let output = "Clean text";
let personaStatus = 200;
let queryStatus = 200;
let personaError = "Access denied";
const personas = [
  { personaId: "p-work", name: "Work" },
  { personaId: "p-personal", name: "Personal" },
];

beforeEach((t) => {
  state.preferences = { apiKey: "tc_test", defaultPersona: "", selectionOutput: "paste" };
  state.selected = "  Delve into this.\n\n";
  state.pasted = [];
  state.copied = [];
  state.hud = [];
  state.errors = [];
  requests.length = 0;
  api.clearApiKeyCache();
  personaStatus = 200;
  queryStatus = 200;
  personaError = "Access denied";
  output = "  Look into this.\n\n";
  t.mock.method(globalThis, "fetch", async (url, options) => {
    const path = new URL(String(url)).pathname;
    const body = options?.body ? JSON.parse(String(options.body)) : {};
    requests.push({ path, body });
    // Match the backend's selection replacement contract; model text normally has no padding.
    const content =
      path === "/query" && body.document && body.selection ? body.document.replace(body.selection, output) : output;
    const result = path.startsWith("/query") ? { content } : path.includes("built-in") ? [] : personas;
    const status = path.startsWith("/query") ? queryStatus : personaStatus;
    return new Response(
      JSON.stringify(status === 200 ? result : { error: path.startsWith("/query") ? "Access denied" : personaError }),
      { status },
    );
  });
});

function humanizeRequest() {
  return requests.find((r) => r.path === "/query/humanize")?.body;
}

test("AI humanize applies Default Persona when the prompt omits a persona", async () => {
  state.preferences.defaultPersona = "work";
  const result = await humanize({ text: state.selected });
  assert.equal(humanizeRequest()?.personaId, "p-work");
  assert.equal(result.persona, "Work");
});

test("an explicit AI persona overrides Default Persona", async () => {
  state.preferences.defaultPersona = "Work";
  await humanize({ text: state.selected, persona: "Personal" });
  assert.equal(humanizeRequest()?.personaId, "p-personal");
});

test("AI humanize keeps global rules when no persona is configured", async () => {
  await humanize({ text: state.selected });
  assert.equal(humanizeRequest()?.personaId, "");
});

test("unknown explicit personas fail without humanizing using another voice", async () => {
  await assert.rejects(humanize({ text: state.selected, persona: "Missing" }), /not found/);
  assert.equal(humanizeRequest(), undefined);
});

for (const mode of ["paste", "copy"]) {
  test(`Humanize Selection preserves indentation and trailing newlines in ${mode} mode`, async () => {
    state.preferences.selectionOutput = mode;
    await runOnSelection("humanize");
    assert.deepEqual(state.errors, []);
    assert.deepEqual(mode === "paste" ? state.pasted : state.copied, [output]);
    assert.equal(humanizeRequest()?.text, state.selected);
  });
}

test("unchanged selections are not pasted", async () => {
  output = state.selected;
  await runOnSelection("humanize");
  assert.deepEqual(state.pasted, []);
  assert.deepEqual(state.hud, ["No AI-sounding phrases found"]);
});

test("empty service responses do not overwrite a selection", async () => {
  output = " \n";
  await runOnSelection("humanize");
  assert.deepEqual(state.pasted, []);
  assert.deepEqual(state.errors, ["ToneClone returned an empty result"]);
});

test("custom rewrite instructions retain fact preservation and the exact source text", async () => {
  state.selected = "We need to explore the details before Friday.\n";
  await runOnSelection("rewrite", "shorter");
  const request = requests.find((r) => r.path === "/query")?.body;
  assert.equal(request?.document, state.selected);
  assert.equal(request?.selection, state.selected.trim());
  assert.match(String(request?.prompt), /dates, numbers, links, and commitments unchanged/);
  assert.match(String(request?.prompt), /Do not replace supplied facts with placeholders/);
  assert.match(String(request?.prompt), /User instructions: shorter/);
  assert.deepEqual(state.pasted, [state.selected.replace(state.selected.trim(), output)]);
});

for (const entry of ["selection", "ai"]) {
  test(`${entry} global humanize skips plan-gated personas for an authenticated free account`, async () => {
    personaStatus = 403;
    state.preferences.defaultPersona = "  ";
    if (entry === "selection") {
      await runOnSelection("humanize");
      assert.deepEqual(state.errors, []);
      assert.deepEqual(state.pasted, [output]);
    } else {
      assert.equal((await humanize({ text: state.selected })).text, output);
    }
    assert.deepEqual(
      requests.map((r) => r.path),
      ["/query/humanize"],
    );
  });

  test(`${entry} humanize still requires an account API key`, async () => {
    state.preferences.apiKey = "";
    if (entry === "selection") {
      await runOnSelection("humanize");
      assert.match(state.errors[0], /authenticate/i);
      assert.deepEqual(state.pasted, []);
    } else {
      await assert.rejects(humanize({ text: state.selected }), /authenticate/i);
    }
    assert.deepEqual(requests, []);
  });

  test(`${entry} humanize rejects an invalid account credential`, async () => {
    queryStatus = 401;
    if (entry === "selection") {
      await runOnSelection("humanize");
      assert.equal(state.errors.length, 1);
      assert.deepEqual(state.pasted, []);
    } else {
      await assert.rejects(humanize({ text: state.selected }));
    }
    assert.deepEqual(
      requests.map((r) => r.path),
      ["/query/humanize"],
    );
  });
}

for (const entry of ["selection", "ai"]) {
  test(`${entry} configured default falls back to global rules after trial expiry`, async () => {
    state.preferences.defaultPersona = "Work";
    personaStatus = 402;
    personaError = "trial_expired";
    if (entry === "selection") {
      await runOnSelection("humanize");
      assert.deepEqual(state.errors, []);
      assert.deepEqual(state.pasted, [output]);
      assert.match(state.hud[0], /global StyleGuard/);
    } else {
      const result = await humanize({ text: state.selected });
      assert.equal(result.styleGuardScope, "global");
    }
    assert.equal(humanizeRequest()?.personaId, "");
  });
}

test("a denied configured-persona lookup does not silently use global rules", async () => {
  state.preferences.defaultPersona = "Work";
  personaStatus = 403;
  await assert.rejects(humanize({ text: state.selected }), /Access denied/);
  assert.equal(humanizeRequest(), undefined);
});

test("an explicitly requested persona is never replaced by global rules after trial expiry", async () => {
  personaStatus = 402;
  personaError = "trial_expired";
  await assert.rejects(humanize({ text: state.selected, persona: "Work" }), /trial_expired/);
  assert.equal(humanizeRequest(), undefined);
});

for (const mode of ["paste", "copy"]) {
  test(`Rewrite Selection preserves source boundary whitespace with an unpadded response in ${mode} mode`, async () => {
    state.selected = "\t  Please explore this before Friday.\r\n\r\n";
    state.preferences.selectionOutput = mode;
    output = "Look into this before Friday.";
    await runOnSelection("rewrite");
    assert.deepEqual(state.errors, []);
    assert.deepEqual(mode === "paste" ? state.pasted : state.copied, ["\t  Look into this before Friday.\r\n\r\n"]);
    assert.equal(requests.find((r) => r.path === "/query")?.body.document, state.selected);
  });
}

test("blank rewrite inputs fail before generation", async () => {
  await assert.rejects(api.rewriteText({ personaId: "p-work", text: " \n\t" }), /Provide text/);
  assert.deepEqual(requests, []);
});

for (const mode of ["humanize", "rewrite"] as const) {
  for (const change of ["selection", "application", "unreadable"]) {
    test(mode + " copies instead of pasting on changed " + change, async (t) => {
      const f = load("./fixtures/raycast.cjs");
      let count = 0;
      if (change === "application") {
        t.mock.method(f, "getFrontmostApplication", async () => ({
          name: "Editor",
          path: requests.length === 0 ? "/First.app" : "/Second.app",
        }));
      } else {
        t.mock.method(f, "getSelectedText", async () => {
          if (++count === 1) return state.selected;
          if (change === "unreadable") throw Error("no selection");
          return "unrelated text";
        });
      }
      await runOnSelection(mode);
      assert.deepEqual(state.pasted, []);
      assert.equal(state.copied.length, 1);
      assert.match(state.hud[0], /copied instead/);
    });
  }
}

for (const mode of ["humanize", "rewrite"] as const) {
  test(mode + " retries missing Windows reads before and after one generation", async (t) => {
    const f = load("./fixtures/raycast.cjs");
    let reads = 0;
    t.mock.method(f, "getSelectedText", async () => {
      if (++reads === 1) throw Error("temporarily unavailable");
      if (reads === 3) return "";
      return state.selected;
    });
    await runOnSelection(mode, undefined, "win32");
    assert.equal(reads, 4);
    assert.equal(requests.filter(({ path }) => path.startsWith("/query")).length, 1);
    assert.equal(state.pasted.length, 1);
    assert.deepEqual(state.copied, []);
  });
}

test("Windows stops before sending when focus changes during a retry", async (t) => {
  const f = load("./fixtures/raycast.cjs");
  let reads = 0;
  t.mock.method(f, "getFrontmostApplication", async () => ({ path: reads ? "other.exe" : "editor.exe" }));
  t.mock.method(f, "getSelectedText", async () => (++reads === 1 ? "" : "other app"));
  await runOnSelection("rewrite", undefined, "win32");
  assert.equal(reads, 1);
  assert.deepEqual(requests, []);
});

test("Windows stops on a different selection after a missed verification read", async (t) => {
  const f = load("./fixtures/raycast.cjs");
  const reads = [state.selected, "", "different", state.selected];
  t.mock.method(f, "getSelectedText", async () => reads.shift());
  await runOnSelection("humanize", undefined, "win32");
  assert.equal(reads.length, 1);
  assert.deepEqual(state.pasted, []);
  assert.deepEqual(state.copied, [output]);
});

test("Windows gives up after four missed reads without requesting a draft", async (t) => {
  const f = load("./fixtures/raycast.cjs");
  const read = t.mock.method(f, "getSelectedText", async () => "");
  await runOnSelection("rewrite", undefined, "win32");
  assert.equal(read.mock.callCount(), 4);
  assert.deepEqual(requests, []);
});

for (const platform of ["darwin", "win32"] as const) {
  for (const mode of ["rewrite", "humanize"] as const) {
    test(
      mode + " preview on " + platform + " waits for approval and rechecks the selection before replacing",
      async () => {
        const { captureSelection, transformSelection, replaceSelection } = load("../utils/selection-action.ts");
        state.preferences.selectionOutput = "preview";
        const selection = await captureSelection(platform);
        let preview;
        await transformSelection(selection, mode, undefined, platform, (p) => {
          preview = p;
        });
        assert.equal(preview.selected, state.selected);
        assert.equal(preview.mode, mode);
        assert.equal(preview.output.trim(), output.trim());
        assert.deepEqual([state.pasted, state.copied], [[], []]);
        await replaceSelection({ ...preview, output: "Manually edited" }, platform);
        assert.deepEqual(state.pasted, ["Manually edited"]);
        state.selected = "Changed selection";
        await replaceSelection(preview, platform);
        assert.deepEqual(state.pasted, ["Manually edited"]);
        assert.deepEqual(state.copied, [preview.output]);
        assert.equal(requests.filter((r) => r.path.startsWith("/query")).length, 1);
      },
    );
  }
}

test("direct preview launches the menu with the result and never pastes if the menu is disabled", async () => {
  const f = load("./fixtures/raycast.cjs");
  state.preferences.selectionOutput = "preview";
  f.LaunchType = { UserInitiated: "userInitiated" };
  let options;
  f.launchCommand = async (args) => {
    options = args;
  };
  await runOnSelection("humanize");
  assert.equal(options.name, "selection-actions");
  assert.equal(options.context.preview.selected, state.selected);
  assert.equal(options.context.preview.output, output);
  assert.deepEqual([state.pasted, state.copied], [[], []]);
  f.launchCommand = async () => {
    throw Error("disabled");
  };
  await runOnSelection("humanize");
  assert.deepEqual(state.pasted, []);
  assert.deepEqual(state.copied, [output]);
});

test("preview refuses an empty edit or changed source app", async (t) => {
  const { captureSelection, replaceSelection } = load("../utils/selection-action.ts");
  const preview = { ...(await captureSelection("darwin")), output: "edit", mode: "rewrite" };
  await assert.rejects(replaceSelection({ ...preview, output: "   " }), /Enter text/);
  t.mock.method(load("./fixtures/raycast.cjs"), "getFrontmostApplication", async () => ({ path: "different.app" }));
  await replaceSelection(preview);
  assert.deepEqual(state.copied, ["edit"]);
  assert.deepEqual(state.pasted, []);
});
