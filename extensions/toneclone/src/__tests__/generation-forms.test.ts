import test from "node:test";
import assert from "node:assert/strict";
import { registerHooks, createRequire } from "node:module";
import { browserSource, pagePreview } from "../utils/browser-source";
const load = createRequire(import.meta.url);
const fixture = new URL("./fixtures/raycast.cjs", import.meta.url).href;
registerHooks({
  resolve(specifier, context, nextResolve) {
    if (["@raycast/api", "@raycast/utils"].includes(specifier)) return { url: fixture, shortCircuit: true };
    return nextResolve(specifier, context);
  },
});
const f = load("./fixtures/raycast.cjs");
const rt = load("react-test-renderer"),
  R = load("react"),
  { act } = R;
globalThis.IS_REACT_ACT_ENVIRONMENT = true;
f.state.preferences = { apiKey: "tc_test_fixture", rememberSelections: false, defaultPersona: "Voice A" };
// Preserve the real React state and effects, substituting host controls only.
function tag(name: string) {
  return (props: object) => R.createElement(name, props);
}
f.Action = Object.assign(tag("Action"), { SubmitForm: "SubmitForm" });
f.ActionPanel = Object.assign(tag("ActionPanel"), { Section: "Section" });
f.List = Object.assign(tag("List"), { EmptyView: "EmptyView" });
f.Form = Object.assign(tag("Form"), {
  Description: "Description",
  TextArea: "TextArea",
  TextField: "TextField",
  Dropdown: Object.assign(tag("Dropdown"), { Item: "Item" }),
  TagPicker: Object.assign(tag("TagPicker"), { Item: "Item" }),
});
f.Icon = {};
f.closeMainWindow = async () => {};
f.popToRoot = async () => {};
f.Detail = "Detail";
f.Keyboard = { Shortcut: { Common: {} } };
const url = "https://user:demo@app.example.org/private-path?private=DEMO#fragment";
test("unshareable browser locations are omitted", () => {
  for (const raw of ["file:///secret.txt", "data:text/plain,private", "invalid", "chrome://extensions"])
    assert.deepEqual(browserSource(raw), { label: "Browser tab", url: "" });
});
for (const command of ["generate-from-browser", "generate-text", "train-from-browser", "train-toneclone"]) {
  test(command + " keeps page and persona context scoped to the current form", async (t) => {
    const browser = command === "generate-from-browser";
    let loads = 0;
    const requests: string[] = [];
    let presetUrl;
    const bodies: Record<string, unknown>[] = [];
    let pushed;
    let failNextCards = false;
    f.useNavigation = () => ({
      push: (view) => {
        pushed = view;
      },
      pop: () => {},
    });
    f.BrowserExtension = {
      getTabs: async () => [{ id: 1, title: url, url, active: true }],
      getContent: async () => {
        loads++;
        return "original " + url;
      },
    };
    const pending = Promise.withResolvers<void>();
    t.mock.method(globalThis, "fetch", async (input, options) => {
      const path = new URL(input).pathname;
      requests.push(path);
      if (path === "/personas")
        return Response.json(
          ["c", "a", "b"].map((personaId) => ({ name: "Voice " + personaId.toUpperCase(), personaId })),
        );
      if (path === "/query/presets") {
        presetUrl = new URL(input).searchParams.get("parentURL");
        return new Response("{}", { status: 503 });
      }
      if (path === "/files/text") {
        bodies.push(JSON.parse(options.body));
        return Response.json({ fileId: "file1" });
      }
      if (path.endsWith("/knowledge")) {
        if (failNextCards) {
          failNextCards = false;
          return new Response("{}", { status: 503 });
        }
        if (path.includes("/b/")) await pending.promise;
        return Response.json([{ name: "card", knowledgeCardId: "card-" + path.split("/")[2] }]);
      }
      if (path === "/query") {
        bodies.push(JSON.parse(options.body));
        return Response.json({ content: "test" });
      }
      return Response.json([]);
    });
    let tree;
    await act(async () => {
      tree = rt.create(R.createElement(R.StrictMode, null, R.createElement(load("../" + command + ".tsx").default)));
    });
    t.after(async () => {
      await act(async () => tree.unmount());
    });
    const field = (id: string) => tree.root.findAll((x) => typeof x.type === "string" && x.props.id === id)[0].props;
    const actions = () => tree.root.findByType("Form").props.actions.props.children;
    const submit = () => R.Children.toArray(actions())[0].props.onSubmit;
    if (command.startsWith("train-")) {
      assert.deepEqual(requests, ["/personas"]);
    }
    if (command === "train-toneclone") {
      assert.equal(loads, 0);
      return;
    }
    if (command === "train-from-browser") {
      assert.equal(loads, 2); // One read per format (text and markdown).
      assert.match(field("sampleName").defaultValue, /^app\.example\.org \d{4}-/);
      assert.doesNotMatch(field("content").value, /private|fragment|demo/i);
      await act(async () => {
        await submit()({
          personaId: "a",
          sampleName: field("sampleName").defaultValue,
          content: field("content").value,
        });
      });
      assert.equal(bodies[0].filename, field("sampleName").defaultValue + ".txt");
      assert.doesNotMatch(JSON.stringify(bodies[0]), /private|fragment|demo/i);
      assert.ok(requests.includes("/personas/a/files"));
      return;
    }
    assert.equal(loads, browser ? 1 : 0);
    assert.equal(presetUrl, "raycast://extensions/jfox/toneclone/manage-presets");
    assert.deepEqual(
      requests.sort(),
      ["/personas", "/personas/a/knowledge", "/personas/builtin", "/query/presets"].sort(),
    );
    assert.equal(field("personaId").value, "a");
    await act(async () => {
      field("prompt").onChange("test");
      if (browser) field("browserContent").onChange("edited safe page");
    });
    failNextCards = true;
    await act(async () => {
      await field("personaId").onChange("c");
    });
    assert.match(R.Children.toArray(actions())[0].props.title, /Retry/);
    await act(async () => {
      await submit()({ personaId: "c" });
    });
    assert.equal(bodies.length, 0);
    assert.deepEqual(field("knowledgeCardIds").value, ["card-c"]);
    await act(async () => {
      await field("personaId").onChange("a");
    });
    let late;
    const stale = submit();
    await act(async () => {
      late = field("personaId").onChange("b");
      await stale({ personaId: "a" });
    });
    await act(async () => {
      await submit()({ personaId: "b" });
    });
    assert.equal(bodies.length, 0);
    await act(async () => {
      await field("personaId").onChange("c");
    });
    await act(async () => {
      pending.resolve();
      await late;
    });
    assert.deepEqual(field("knowledgeCardIds").value, ["card-c"]);
    await act(async () => {
      await submit()({ personaId: "c" });
    });
    assert.equal(bodies[0].personaId, "c");
    assert.deepEqual(bodies[0].knowledgeCardIds, ["card-c"]);
    if (browser) {
      assert.equal(bodies[0].parentUrl, "https://app.example.org");
      assert.match(String(bodies[0].context), /edited safe page/);
      assert.doesNotMatch(JSON.stringify(bodies[0]), /private|fragment|demo|original/i);
    }
    await act(async () => tree.update(pushed));
    const section = R.Children.toArray(actions()).find((el) => el.type === "Section");
    const custom = R.Children.toArray(section.props.children).find((el) => el.props.title === "Custom Prompt");
    await act(async () => {
      await custom.props.onAction();
    });
    const detailTree = tree;
    await act(async () => {
      tree = rt.create(pushed);
    });
    t.after(async () => {
      await act(async () => detailTree.unmount());
    });
    await act(async () => {
      field("customPrompt").onChange("shorten");
    });
    await act(async () => {
      await field("personaId").onChange("a");
    });
    await act(async () => {
      await submit()({ personaId: "a" });
    });
    const updatedActions = detailTree.root.findByType("Form").props.actions.props.children;
    const updatedSection = R.Children.toArray(updatedActions).find((el) => el.type === "Section");
    const shorter = R.Children.toArray(updatedSection.props.children).find((el) => el.props.title === "Make Shorter");
    await act(async () => {
      await shorter.props.onAction();
    });
    assert.equal(bodies[2].personaId, "a");
    assert.deepEqual(bodies[2].knowledgeCardIds, ["card-a"]);
    assert.equal(bodies[1].personaId, "a");
    assert.deepEqual(bodies[1].knowledgeCardIds, ["card-a"]);
    assert.doesNotMatch(JSON.stringify(bodies[1]), /private|fragment|demo|original/i);
  });
}

test("page previews strip canonical, encoded and signed URL variants", () => {
  const sample = [
    url,
    url.split("#")[0],
    encodeURIComponent(url),
    "https://app.example.org/private-path",
    "https://cdn.example.org/file?signature=DEMO",
  ].join(" ");
  const text = pagePreview(sample, url);
  assert.doesNotMatch(text, /private|demo|signature|fragment/i);
  assert.match(text, /app.example.org/);
});

test("a short active URL does not leave a private suffix behind", () => {
  assert.equal(pagePreview("https://example.org/path?key=demo", "https://example.org/"), "example.org");
});

for (const action of ["reply-to-selection", "train-from-selection", "selection-actions"]) {
  test(action + " reads the source once and keeps it local until submission", async (t) => {
    if (process.platform === "win32") t.mock.timers.enable({ apis: ["setTimeout"] });
    f.List.Section = "ListSection";
    f.List.Item = "ListItem";
    const reads = t.mock.method(f, "getSelectedText", async () => "Can you do Tuesday?");
    const calls = [];
    let pushed;
    f.useNavigation = () => ({
      push: (view) => {
        pushed = view;
      },
    });
    t.mock.method(globalThis, "fetch", async (input, options) => {
      const path = new URL(input).pathname;
      calls.push([path, options.body && JSON.parse(options.body)]);
      if (path === "/personas") return Response.json([{ name: "Voice A", personaId: "a" }]);
      if (path === "/query") return Response.json({ content: "Thursday works." });
      if (path === "/files/text") return Response.json({ fileId: "upload" });
      return Response.json([]);
    });
    let tree;
    await act(async () => {
      tree = rt.create(
        R.createElement(
          R.StrictMode,
          null,
          R.createElement(load("../" + action + ".tsx").default, { arguments: { instructions: "Suggest Thursday" } }),
        ),
      );
    });
    t.after(async () => {
      await act(async () => tree.unmount());
    });
    // Flush the Windows focus delay after React has mounted the selection loader.
    if (process.platform === "win32") await act(async () => t.mock.timers.runAll());
    assert.equal(reads.mock.callCount(), 1);
    assert.ok(calls.every(([, body]) => !body));
    if (action === "selection-actions") {
      assert.equal(calls.length, 0);
      const items = tree.root.findAllByType("ListItem");
      assert.equal(items.length, 4);
      await act(async () => items[0].props.actions.props.children.props.onAction());
      assert.equal(pushed.props.action, "reply");
      assert.equal(pushed.props.selection.selected, "Can you do Tuesday?");
      return;
    }
    const field = (id) => tree.root.findAll((x) => typeof x.type === "string" && x.props.id === id)[0].props;
    const submit = () =>
      R.Children.toArray(tree.root.findByType("Form").props.actions.props.children)[0].props.onSubmit;
    if (action === "reply-to-selection") {
      assert.equal(field("message").value, "Can you do Tuesday?");
      assert.equal(field("prompt").value, "Suggest Thursday");
      await act(async () => field("message").onChange("  "));
      await act(async () => submit()({ personaId: "a" }));
      assert.equal(calls.filter(([path]) => path === "/query").length, 0);
      await act(async () => field("message").onChange("Edited question"));
      await act(async () => submit()({ personaId: "a" }));
      const queries = calls.filter(([path]) => path === "/query");
      assert.equal(queries.length, 1);
      assert.equal(queries[0][1].context, "Edited question");
      assert.match(queries[0][1].prompt, /Suggest Thursday/);
      assert.equal(pushed.props.content, "Thursday works.");
      assert.deepEqual(f.state.pasted, []);
    } else {
      assert.equal(field("content").defaultValue, "Can you do Tuesday?");
      assert.equal(field("inputType").value, "text");
      await act(async () =>
        submit()({ inputType: "text", filename: "My sample", personaId: "a", content: "Edited sample" }),
      );
      assert.equal(calls.find(([path]) => path === "/files/text")[1].content, "Edited sample");
      assert.deepEqual(calls.find(([path]) => path === "/personas/a/files")[1].fileIds, ["upload"]);
    }
  });
}

test("a preview opens without reading a fresh selection, and copies the edited text only on request", async (t) => {
  const reads = t.mock.method(f, "getSelectedText", async () => "Different document");
  const copies = t.mock.method(f.Clipboard, "copy", async () => {});
  const pastes = t.mock.method(f.Clipboard, "paste", async () => {});
  const preview = { selected: "Source", output: "Suggested", mode: "rewrite" };
  let tree;
  await act(async () => {
    tree = rt.create(R.createElement(load("../selection-actions.tsx").default, { launchContext: { preview } }));
  });
  t.after(async () => {
    await act(async () => tree.unmount());
  });
  assert.equal(reads.mock.callCount(), 0);
  const [output, original] = tree.root.findAllByType("TextArea");
  assert.equal(original.props.value, "Source");
  assert.equal(output.props.value, "Suggested");
  await act(async () => output.props.onChange("Edited"));
  assert.equal(copies.mock.callCount(), 0);
  await act(async () => tree.root.findByType("Form").props.actions.props.children[1].props.onAction());
  assert.deepEqual(copies.mock.calls[0].arguments, ["Edited"]);
  assert.equal(pastes.mock.callCount(), 0);
});

test("missing selections offer manual forms only", async (t) => {
  if (process.platform === "win32") t.mock.timers.enable({ apis: ["setTimeout"] });
  f.List.Section = "ListSection";
  f.List.Item = "ListItem";
  t.mock.method(f, "getSelectedText", async () => "  ");
  let tree;
  await act(async () => {
    tree = rt.create(R.createElement(load("../selection-actions.tsx").default, {}));
  });
  t.after(async () => {
    await act(async () => tree.unmount());
  });
  // Flush the Windows focus delay after React has mounted the selection loader.
  if (process.platform === "win32") await act(async () => t.mock.timers.runAll());
  assert.deepEqual(
    tree.root.findAllByType("ListItem").map((item) => item.props.title),
    ["Reply to Selection", "Train from Selection"],
  );
});
