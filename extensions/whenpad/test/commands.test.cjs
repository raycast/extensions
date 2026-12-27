const assert = require("node:assert/strict");
const { registerHooks } = require("node:module");
const { test, beforeEach, afterEach } = require("node:test");
const { pathToFileURL } = require("node:url");
const { setTimeout: wait } = require("node:timers/promises");
const React = require("react");
const { act } = React;
const { create } = require("react-test-renderer");

global.IS_REACT_ACT_ENVIRONMENT = true;
const key = "x".repeat(72);
const row = {
  id: "sample",
  title: "Water ferns",
  section: "Tomorrow",
  bucket: "tomorrow",
  revision: "12:0",
  hasNote: true,
  canComplete: true,
};
const showToday = { name: "show-today", type: "userInitiated" };
let confirmed, events, response, renderer, verified, preference, listEnabled;

// Load the actual command bundles, replacing both host APIs. Never invoke the Mac app.
Object.assign(exports, {
  Keyboard: {
    Shortcut: {
      Common: {
        Open: { modifiers: ["cmd"], key: "o" },
        New: { modifiers: ["cmd"], key: "n" },
        Refresh: { modifiers: ["cmd"], key: "r" },
      },
    },
  },
  Icon: { Warning: "warning" },
  Color: { Orange: "orange" },
  Toast: { Style: {} },
  LaunchType: { UserInitiated: "userInitiated" },
  useNavigation: () => ({ pop: () => events.push("pop") }),
  async launchCommand(options) {
    events.push(options);
    if (!listEnabled) throw new Error("Command disabled");
  },
  ActionPanel: component("Actions", { Submenu: "Submenu" }),
  confirmAlert: async () => confirmed,
  getPreferenceValues: () => ({ key: preference }),
  open: (...args) => events.push(args),
  showToast: (value) => events.push(value),
  execFile(file, args, options, callback) {
    return {
      stdin: {
        on() {
          return this;
        },
        end(input) {
          if (file === "/usr/bin/codesign") {
            assert.deepEqual(args, [
              "--verify",
              '-R=anchor apple generic and identifier "app.whenpad.mac" and certificate leaf[subject.OU] = "NZ57575BWX" and info[WhenPadRaycastProtocol] = "2"',
              "/Applications/WhenPad.app",
            ]);
            assert.equal(input, undefined);
            callback(verified ? null : new Error("signature"), "");
          } else {
            assert.equal(file, "/Applications/WhenPad.app/Contents/MacOS/WhenPad");
            assert.deepEqual(args, ["--raycast"]);
            assert.deepEqual(options.env, { PATH: "/usr/bin:/bin" });
            const payload = JSON.parse(input);
            assert.equal(payload.key, key);
            delete payload.key;
            events.push(payload);
            Promise.resolve(response(payload, options.signal)).then((output) =>
              callback(output instanceof Error ? output : null, JSON.stringify(output)),
            );
          }
        },
      },
    };
  },
});
function component(name, props) {
  return Object.assign(({ children, ...rest }) => React.createElement(name, rest, children), props);
}
exports.Action = component("Action", { SubmitForm: "Submit", Push: "Push" });
exports.Form = component("Form", {
  TextField: "Text",
  Description: "Description",
  Dropdown: component("Dropdown", { Item: "Option" }),
});
exports.List = component("List", {
  Dropdown: component("Scope", { Item: "Choice" }),
  Item: "Row",
  EmptyView: "Empty",
  Section: "Section",
});
const hooks = registerHooks({
  resolve(name, context, next) {
    if (name === "@raycast/api" || name === "node:child_process")
      return { shortCircuit: true, url: pathToFileURL(__filename).href };
    return next(name, context);
  },
});
const capture = require("../dist/quick-capture.js").default;
const today = require("../dist/show-today.js").default;
const search = require("../dist/search-tasks.js").default;
hooks.deregister();

beforeEach(() => {
  events = [];
  confirmed = false;
  listEnabled = true;
  verified = true;
  preference = key;
  response = (p) => ({ rows: [p.op === "browse" ? { ...row, section: "Today", bucket: "today" } : row] });
});
afterEach(async () => {
  await act(() => renderer?.unmount());
});
const props = (type) => renderer.root.findByType(type).props;
async function render(command) {
  await act(() => {
    renderer = create(React.createElement(command));
  });
  await act(() => wait(20));
}

test("capture previews inside Raycast and double Return writes once", async () => {
  response = (p) => ({ title: row.title, destination: "Tomorrow", mutated: p.op === "add" });
  await render(capture);
  assert.equal(props("Form").enableDrafts, false);
  assert.equal(props("Text").storeValue, false);
  const values = { text: "Water ferns tomorrow", bucket: props("Dropdown").value };
  await act(() => {
    props("Text").onChange(values.text);
    assert.equal(values.bucket, "auto");
  });
  await act(() => wait(230));
  assert.equal(props("Description").text, row.title);
  assert.equal(renderer.root.findAllByType("Option")[0].props.title, "Automatic · Tomorrow");
  const save = props("Form").actions.props.children[0].props.onSubmit;
  await act(async () => {
    await Promise.all([save(values), save(values)]);
  });
  assert.deepEqual(events, [
    { op: "preview", text: values.text },
    { op: "add", text: values.text },
    showToday,
  ]);
});

test("a disabled list command reports the saved destination without repeating the write", async () => {
  listEnabled = false;
  response = () => ({ mutated: true, destination: "Today" });
  await render(capture);
  await act(() => {
    props("Text").onChange("First");
  });
  await act(async () => {
    await props("Form").actions.props.children[0].props.onSubmit({ text: "First", bucket: "auto" });
  });
  assert.equal(props("Text").value, "");
  assert.equal(events.at(-1).title, "Added to Today");
  assert.match(events.at(-1).message, /Couldn’t open/);
  assert.equal(events.filter((e) => e.op === "add").length, 1);
});

test("leaving during a pending save does not reopen the list", async () => {
  const { promise, resolve } = Promise.withResolvers();
  response = () => promise;
  await render(capture);
  let saving;
  await act(() => {
    saving = props("Form").actions.props.children[0].props.onSubmit({ text: "First", bucket: "auto" });
  });
  await act(() => renderer.unmount());
  resolve({ mutated: true, destination: "Today" });
  await saving;
  assert.ok(!events.some((e) => e.name === showToday.name));
});

test("typing the next capture before the save returns preserves the new draft", async () => {
  const { promise, resolve } = Promise.withResolvers();
  response = () => promise;
  await render(capture);
  await act(() => {
    props("Text").onChange("First");
  });
  let saving;
  await act(() => {
    saving = props("Form").actions.props.children[0].props.onSubmit({ text: "First", bucket: "today" });
  });
  await act(() => {
    props("Text").onChange("Second");
  });
  await act(async () => {
    resolve({ mutated: true, destination: "Today" });
    await saving;
  });
  assert.equal(props("Text").value, "Second");
  assert.equal(events.at(-1).title, "Added to Today");
  assert.ok(!events.some((e) => e.name === showToday.name));
  response = () => ({ mutated: true, destination: "Today" });
  await act(async () => {
    await props("Form").actions.props.children[0].props.onSubmit({ text: "Second", bucket: "today" });
  });
  assert.deepEqual(events.at(-1), showToday);
});

for (const [command, op, text] of [
  [today, "browse", ""],
  [search, "search", "ferns"],
]) {
  test(`returning from Quick Capture refreshes ${op} with the current filter`, async () => {
    response = () => ({ rows: [] });
    await render(command);
    if (text) {
      await act(() => {
        props("List").onSearchTextChange(text);
      });
      await act(() => wait(230));
    }
    const actions = React.Children.toArray(props("Empty").actions.props.children);
    const add = actions.find((a) => a.type === "Push");
    // Model a committed capture with a second draft still open, followed by Esc.
    response = () => ({ rows: [{ ...row, section: "Today", bucket: "today" }] });
    await act(() => add.props.onPop?.());
    await act(() => wait(text ? 230 : 20));
    assert.deepEqual(events, [
      { op, text },
      { op, text },
    ]);
    assert.equal(props("Row").title, row.title);
  });
}

test("saving from a filtered horizon pops to a fresh Today list without relaunching itself", async () => {
  response = (p) => (p.op === "add" ? { mutated: true, destination: "Today" } : { rows: [] });
  await render(today);
  await act(() => {
    props("List").searchBarAccessory.props.onChange("this_week");
    props("List").onSearchTextChange("old filter");
  });
  await act(() => wait(230));
  const add = React.Children.toArray(props("Empty").actions.props.children).find((a) => a.type === "Push");
  const list = renderer;
  await act(() => {
    renderer = create(add.props.target);
  });
  await act(async () => {
    await props("Form").actions.props.children[0].props.onSubmit({ text: "Sample", bucket: "auto" });
  });
  assert.ok(events.includes("pop"));
  assert.ok(!events.some((e) => e.name === showToday.name));
  await act(() => {
    renderer.unmount();
    add.props.onPop();
  });
  renderer = list;
  await act(() => wait(20));
  assert.equal(props("List").searchBarAccessory.props.value, "echoes");
  assert.equal(props("List").searchText, "");
  assert.deepEqual(events.at(-1), { op: "browse", text: "" });
});

test("Today completes the displayed revision, keeps the next row selected and offers recovery", async () => {
  const next = { ...row, id: "next" };
  let rows = [{ ...row, id: "before" }, row, next].map((r) => ({ ...r, section: "Today", bucket: "today" }));
  response = (p) => {
    if (p.op === "browse") return { rows };
    rows = rows.filter((r) => r.id !== p.id);
    return { mutated: true };
  };
  await render(today);
  await act(() => {
    props("List").onSelectionChange(row.id);
  });
  await act(async () => {
    await renderer.root.findAllByType("Row")[1].props.actions.props.children[0].props.onAction();
  });
  await act(() => wait(20));
  assert.deepEqual(events[1], { op: "complete", id: row.id, revision: row.revision });
  assert.equal(events.at(-1).op, "browse");
  assert.equal(props("List").selectedItemId, next.id);
  await events[2].primaryAction.onAction();
  assert.deepEqual(events.at(-1), ["whenpad://item/sample", "/Applications/WhenPad.app"]);
});

test("Search opens by default and completes only through the secondary action", async () => {
  await render(search);
  await act(() => {
    props("List").onSearchTextChange("fern");
  });
  await act(() => wait(230));
  const [primary, secondary] = React.Children.toArray(props("Row").actions.props.children);
  assert.equal(primary.props.title, "Open in WhenPad");
  assert.equal(secondary.props.title, "Complete Task");
  await primary.props.onAction();
  assert.deepEqual(events, [
    { op: "search", text: "fern" },
    ["whenpad://item/sample", "/Applications/WhenPad.app"],
  ]);
  response = (p) => (p.op === "complete" ? { mutated: true } : { rows: [] });
  await act(async () => {
    await secondary.props.onAction();
  });
  assert.deepEqual(events[2], { op: "complete", id: row.id, revision: row.revision });
});

test("opening a row rechecks the installed app before handing it the ID", async () => {
  await render(today);
  verified = false;
  const actions = React.Children.toArray(props("Row").actions.props.children);
  await actions.find((a) => a.props.title === "Open in WhenPad").props.onAction();
  assert.equal(events.some(Array.isArray), false);
  assert.match(events.at(-1).title, /open WhenPad/);
});

test("warnings distinguish the punt limit from probation without hiding notes", async () => {
  response = () => ({
    rows: ["finalPunt", "probation", undefined].map((warning, i) => ({
      ...row,
      id: String(i),
      section: "Today",
      bucket: "today",
      warning,
    })),
  });
  await render(today);
  const [limit, probation, ordinary] = renderer.root.findAllByType("Row").map((r) => r.props.accessories);
  assert.equal(limit[0].text, "Punt limit");
  assert.equal(probation[0].text, "Probation");
  assert.match(limit[0].tooltip, /next punt or missed deadline/i);
  assert.match(probation[0].tooltip, /missed deadline.*back to Purgatory/i);
  assert.equal(limit.at(-1).tooltip, "Has a note");
  assert.equal(ordinary.length, 1);
});

test("blank search reads nothing and debounced results include the horizon", async () => {
  await render(search);
  assert.equal(events.length, 0);
  await act(() => {
    props("List").onSearchTextChange("f");
  });
  await act(() => {
    props("List").onSearchTextChange("ferns");
  });
  await act(() => wait(230));
  assert.deepEqual(events, [{ op: "search", text: "ferns" }]);
  assert.equal(props("Row").accessories.at(-1).tag, "Tomorrow");
});

test("incompatible builds get no data", async () => {
  verified = false;
  await render(today);
  assert.equal(events.length, 0);
  assert.match(props("Empty").description, /compatible/);
});

test("an oversized preference needs a new key, not a different task", async () => {
  preference = "x".repeat(65537);
  await render(today);
  assert.match(props("Empty").description, /new key/);
  assert.equal(events.length, 0);
});

test("feedback rows open the native flow instead of completing", async () => {
  response = () => ({
    rows: [{ ...row, section: "Today", bucket: "today", id: "founders-sample", canComplete: false }],
  });
  await render(today);
  const actions = React.Children.toArray(props("Row").actions.props.children);
  assert.equal(actions[0].props.title, "Open in WhenPad");
  assert.ok(actions.every((action) => action.props.title !== "Complete Task"));
  await actions[0].props.onAction();
  assert.deepEqual(events.at(-1), ["whenpad://item/founders-sample", "/Applications/WhenPad.app"]);
});

test("refresh disables actions while pending, then removes revoked tasks and offers repair", async () => {
  await render(today);
  const { promise, resolve } = Promise.withResolvers();
  response = () => promise;
  const actions = React.Children.toArray(props("Row").actions.props.children);
  await act(() => {
    actions.find((a) => a.props.title === "Refresh").props.onAction();
  });
  await act(() => wait(20));
  assert.equal(props("Row").title, row.title);
  assert.equal(props("Row").actions, undefined);
  await act(async () => {
    resolve({ error: "denied" });
  });
  assert.match(props("Empty").description, /new key/);
  assert.equal(renderer.root.findAllByType("Row").length, 0);
  const repair = React.Children.toArray(props("Empty").actions.props.children)[0];
  assert.equal(repair.props.title, "Open Extension Preferences");
});

test("a canceled search cannot replace a later result, and clearing the query clears rows", async () => {
  const { promise, resolve } = Promise.withResolvers();
  let firstSignal;
  response = (p, signal) => {
    if (p.text !== "old") return { rows: [{ ...row, title: "New" }] };
    firstSignal = signal;
    return promise;
  };
  await render(search);
  const type = async (text) => {
    await act(() => {
      props("List").onSearchTextChange(text);
    });
    await act(() => wait(230));
  };
  await type("old");
  await type("new");
  assert.ok(firstSignal.aborted);
  await act(async () => {
    resolve({ rows: [{ ...row, title: "Old" }] });
  });
  assert.equal(props("Row").title, "New");
  await act(() => {
    props("List").onSearchTextChange("");
  });
  assert.equal(renderer.root.findAllByType("Row").length, 0);
});

test("a stale revision is a definite rejection", async () => {
  await render(today);
  response = (p) =>
    p.op === "complete"
      ? { error: "changed" }
      : { rows: [{ ...row, section: "Today", bucket: "today", title: "Updated", revision: "13:0" }] };
  await act(async () => {
    await props("Row").actions.props.children[0].props.onAction();
  });
  assert.equal(events[2].title, "Task not completed");
  assert.match(events[2].message, /changed/);
  await act(() => wait(20));
  assert.equal(props("Row").title, "Updated");
});

test("denied completion removes prior rows before the next read returns", async () => {
  await render(today);
  const { promise, resolve } = Promise.withResolvers();
  response = (p) => (p.op === "complete" ? { error: "denied" } : promise);
  await act(async () => {
    await props("Row").actions.props.children[0].props.onAction();
  });
  await act(() => wait(20));
  assert.equal(renderer.root.findAllByType("Row").length, 0);
  await act(async () => {
    resolve({ error: "denied" });
  });
  assert.match(props("Empty").description, /new key/);
});

test("invalid capture preserves the draft and reports a definite rejection", async () => {
  response = () => ({ error: "invalid" });
  await render(capture);
  await act(() => {
    props("Text").onChange(".");
  });
  await act(async () => {
    await props("Form").actions.props.children[0].props.onSubmit({ text: ".", bucket: "today" });
  });
  assert.equal(props("Text").value, ".");
  assert.equal(events.at(-1).title, "Task not saved");
});

test("ambiguous failure preserves input and does not automatically retry", async () => {
  response = () => new Error("private path");
  await render(capture);
  const text = "Water ferns";
  await act(() => {
    props("Text").onChange(text);
  });
  await act(async () => {
    await props("Form").actions.props.children[0].props.onSubmit({ text, bucket: "today" });
  });
  assert.equal(props("Text").value, text);
  assert.equal(events.at(-1).title, "Couldn’t confirm save");
  assert.match(events.at(-1).message, /Check your pad/);
  assert.equal(events.filter((e) => e.op === "add").length, 1);
});

test("choosing a horizon explicitly overrides the detected date for preview and save", async () => {
  response = (p) => ({ title: row.title, destination: "Month", mutated: p.op === "add" });
  await render(capture);
  const values = { text: "Water ferns tomorrow", bucket: "this_month" };
  await act(() => {
    props("Text").onChange(values.text);
    props("Dropdown").onChange(values.bucket);
  });
  await act(() => wait(230));
  await act(async () => {
    await props("Form").actions.props.children[0].props.onSubmit(values);
  });
  assert.deepEqual(events, [{ op: "preview", ...values }, { op: "add", ...values }, showToday]);
});

test("Echoes follow Today and move back to Today, and the picker can browse Week", async () => {
  const first = { ...row, id: "first", section: "Today", bucket: "today" };
  response = (p) =>
    p.op === "move" ? { mutated: true, destination: "Today" } : { rows: p.section ? [] : [first, row] };
  await render(today);
  assert.deepEqual(
    renderer.root.findAllByType("Section").map((s) => s.props.title),
    ["Today", "Echoes · Tomorrow"],
  );
  const echo = renderer.root.findAllByType("Row")[1];
  const actions = React.Children.toArray(echo.props.actions.props.children);
  assert.equal(actions[1].props.title, "Move to Today");
  await act(async () => {
    await actions[1].props.onAction();
  });
  assert.deepEqual(events[1], {
    op: "move",
    id: row.id,
    revision: row.revision,
    source: "tomorrow",
    bucket: "today",
    confirmedPunt: false,
  });
  await act(() => {
    props("List").searchBarAccessory.props.onChange("this_week");
  });
  await act(() => wait(20));
  assert.equal(events.at(-1).section, "this_week");
  assert.equal(props("Empty").title, "Week is clear");
});

test("punt menu excludes the current horizon and requires confirmation at the limit", async () => {
  const task = { ...row, bucket: "today", section: "Today", warning: "finalPunt" };
  response = (p) => (p.op === "move" ? { mutated: true, destination: "Purgatory" } : { rows: [task] });
  await render(today);
  const punt = () => {
    const menu = React.Children.toArray(props("Row").actions.props.children).find(
      (a) => a.type === "Submenu",
    );
    assert.deepEqual(menu.props.shortcut, { modifiers: ["cmd"], key: "p" });
    const targets = React.Children.toArray(menu.props.children);
    assert.equal(targets.length, 5);
    assert.equal(targets[0].props.title, "Punt to Tomorrow");
    return targets[0].props.onAction();
  };
  await act(async () => {
    await punt();
  });
  await act(() => wait(20));
  assert.ok(events.every((e) => e.op !== "move"));
  confirmed = true;
  await act(async () => {
    await punt();
  });
  assert.deepEqual(
    events.find((e) => e.op === "move"),
    {
      op: "move",
      id: row.id,
      revision: row.revision,
      source: "today",
      bucket: "tomorrow",
      confirmedPunt: true,
    },
  );
  assert.ok(events.some((e) => e.title === "Sent to Purgatory"));
});
