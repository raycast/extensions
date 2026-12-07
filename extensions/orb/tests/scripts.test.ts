import assert from "node:assert/strict";
import test from "node:test";
import {
  frontTab,
  gone,
  listSpaces,
  newPrivateWindow,
  newWindow,
  notRunning,
  noWindow,
  selectSpace,
  selectTab,
  spaceRows,
} from "../src/orb.ts";

const load = (script: string, application: (target: string | number) => object): ((argv: string[]) => string) =>
  new Function("Application", `${script}\nreturn run;`)(application);

const strict = <T extends object>(object: T): T =>
  new Proxy(object, {
    get: (target, key) => {
      if (key in target) return Reflect.get(target, key);
      throw new Error(`the script read ${String(key)}`);
    },
  });

const noSuchObject = () => {
  throw Object.assign(new Error("Orb has no window open."), { errorNumber: -1728 });
};

type Tab = { id: string; name: string; url: string };
type Space = { id: string; name: string; tabs: () => Tab[] };
const tab = (id: string): Tab => ({ id, name: `Title ${id}`, url: `https://example.com/${id}` });
const elements = (items: () => { id: string; name: string }[], more: object = {}) =>
  strict({ id: () => items().map((x) => x.id), name: () => items().map((x) => x.name), ...more });
const orb = (spaces: Space[], current: string, log: string[] = []) => {
  const spaceTabs = (space: Space) =>
    elements(space.tabs, {
      url: () => space.tabs().map((t) => t.url),
      byId: (id: string) => strict({ exists: () => space.tabs().some((t) => t.id === id), shows: `tab ${id}` }),
    });
  return strict({
    running: () => true,
    currentSpace: strict({ id: () => current }),
    spaces: elements(() => spaces, {
      byId: (id: string) => {
        const space = spaces.find((s) => s.id === id);
        return strict({
          exists: () => !!space,
          shows: `space ${id}`,
          get spaceTabs() {
            return space ? spaceTabs(space) : strict({ byId: () => strict({ exists: () => false }) });
          },
        });
      },
    }),
    select: (target: { shows: string }) => log.push(`select ${target.shows}`),
    windows: () => [
      strict({ mode: () => "incognito" }),
      strict({
        mode: () => "normal",
        set index(value: number) {
          log.push(`index=${value}`);
        },
      }),
    ],
    activate: () => log.push("activate"),
  });
};
const home: Space = { id: "s1", name: "Home", tabs: () => [tab("a"), tab("b")] };
const work: Space = { id: "s2", name: "", tabs: () => [] };

test("the list script reads every Space's tabs by id, title and URL, and marks the Space the front window shows", () => {
  assert.deepEqual(spaceRows(load(listSpaces, () => orb([home, work], "s2"))(["surf.orb.Orb"])), [
    {
      id: "s1",
      name: "Home",
      current: false,
      tabs: [
        { spaceId: "s1", spaceName: "Home", id: "a", title: "Title a", url: "https://example.com/a" },
        { spaceId: "s1", spaceName: "Home", id: "b", title: "Title b", url: "https://example.com/b" },
      ],
    },
    { id: "s2", name: "Untitled Space", current: true, tabs: [] },
  ]);
});

test("the list script reads the tab ids again after titles and URLs, so a Space reordered in between lists no tabs instead of mixing rows", () => {
  let order = [tab("a"), tab("b")];
  let reads = 0;
  const moving: Space = { id: "s1", name: "Home", tabs: () => (++reads === 4 ? (order = [tab("b"), tab("a")]) : order) };
  const rows = spaceRows(load(listSpaces, () => orb([moving, { ...work, tabs: () => [tab("c")] }], "s1"))(["surf.orb.Orb"]));
  assert.deepEqual(
    rows.map((s) => s.tabs.map((t) => t.id)),
    [[], ["c"]],
  );
});

test("with Orb not running, every script answers not-running and touches nothing but running(), for a bundle id (as text) and a pid (as a number)", () => {
  for (const script of [listSpaces, selectSpace, selectTab, newWindow, newPrivateWindow, frontTab]) {
    for (const [target, expected] of [
      ["surf.orb.Orb", "surf.orb.Orb"],
      ["123", 123],
    ] as const) {
      const targets: (string | number)[] = [];
      const run = load(script, (t) => {
        targets.push(t);
        return strict({ running: () => false });
      });
      assert.equal(run([target, "s1", "a"]), notRunning);
      assert.deepEqual(targets, [expected]);
    }
  }
});

test("with no normal window open, Orb's -1728 answer becomes no-window, and any other error still throws", () => {
  const closed = { running: () => true, spaces: strict({ id: noSuchObject, byId: noSuchObject }) };
  for (const script of [listSpaces, selectSpace, selectTab]) {
    assert.equal(load(script, () => strict(closed))(["surf.orb.Orb", "s1", "a"]), noWindow);
  }
  const denied = () => {
    throw Object.assign(new Error("Not authorized to send Apple events to Orb."), { errorNumber: -1743 });
  };
  assert.throws(() => load(listSpaces, () => strict({ running: () => true, spaces: strict({ id: denied }) }))(["x"]), /Not authorized/);
});

test("selecting a tab or a Space shows it, raises the front normal window over a private one and then activates Orb", () => {
  const log: string[] = [];
  assert.equal(load(selectTab, () => orb([home, work], "s2", log))(["surf.orb.Orb", "s1", "b"]), "ok");
  assert.deepEqual(log, ["select tab b", "index=1", "activate"]);
  log.length = 0;
  assert.equal(load(selectSpace, () => orb([home, work], "s2", log))(["surf.orb.Orb", "s2"]), "ok");
  assert.deepEqual(log, ["select space s2", "index=1", "activate"]);
});

test("selecting a tab or a Space that is no longer there answers gone and changes nothing", () => {
  const log: string[] = [];
  const run = (script: string, ...ids: string[]) => load(script, () => orb([home, work], "s2", log))(["surf.orb.Orb", ...ids]);
  assert.equal(run(selectTab, "s1", "zz"), gone);
  assert.equal(run(selectTab, "s9", "a"), gone);
  assert.equal(run(selectSpace, "s9"), gone);
  assert.deepEqual(log, []);
});

test("the window scripts open their window before activating Orb", () => {
  for (const [script, opens] of [
    [newWindow, "make window"],
    [newPrivateWindow, "new private window"],
  ] as const) {
    const log: string[] = [];
    const run = load(script, () =>
      strict({
        running: () => true,
        Window: () => strict({ make: () => log.push("make window") }),
        newPrivateWindow: () => log.push("new private window"),
        activate: () => log.push("activate"),
      }),
    );
    assert.equal(run(["surf.orb.Orb"]), "ok");
    assert.deepEqual(log, [opens, "activate"]);
  }
});

test("the front tab script reads the active tab of the frontmost normal window only, and answers no-window with none", () => {
  const front = (mode: string, title: string) =>
    strict({ mode: () => mode, activeTab: strict({ title: () => title, url: () => `https://${title}.example/` }) });
  const read = (windows: object[]) =>
    load(frontTab, () => strict({ running: () => true, windows: () => windows }))(["surf.orb.Orb"]);
  assert.deepEqual(JSON.parse(read([strict({ mode: () => "incognito" }), front("normal", "a"), front("normal", "b")])), {
    title: "a",
    url: "https://a.example/",
  });
  assert.equal(read([strict({ mode: () => "incognito" })]), noWindow);
});
