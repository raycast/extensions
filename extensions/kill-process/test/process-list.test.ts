import * as assert from "node:assert/strict";
import { test } from "node:test";
import {
  LIST_LAYOUT,
  VISIBLE_ROWS,
  isSortBy,
  PAGE_SIZE,
  selectProcesses,
  splitNotResponding,
  takePage,
} from "../src/utils/process-list";
import { Process } from "../src/types";

const process = (overrides: Partial<Process>): Process => ({
  id: 1,
  pid: 0,
  cpu: 0,
  mem: 0,
  type: "binary",
  path: "",
  processName: "",
  appName: undefined,
  ...overrides,
});

const options = {
  query: "",
  sortBy: "cpu" as const,
  searchInPaths: false,
  searchInPid: false,
  prioritizeApps: false,
};

const names = (processes: Process[]) => processes.map((item) => item.processName);

test("sorts by cpu or memory, highest first", () => {
  const processes = [
    process({ id: 1, processName: "idle", cpu: 0, mem: 900 }),
    process({ id: 2, processName: "busy", cpu: 40, mem: 100 }),
    process({ id: 3, processName: "medium", cpu: 5, mem: 500 }),
  ];

  assert.deepEqual(names(selectProcesses(processes, options)), ["busy", "medium", "idle"]);
  assert.deepEqual(names(selectProcesses(processes, { ...options, sortBy: "memory" })), ["idle", "medium", "busy"]);
});

test("keeps processes with the same usage in a fixed order between refreshes", () => {
  const idle = [
    process({ id: 30, processName: "svchost", mem: 10 }),
    process({ id: 10, processName: "svchost", mem: 10 }),
    process({ id: 20, processName: "conhost", mem: 10 }),
    process({ id: 40, processName: "lsass", mem: 50 }),
  ];
  const expected = [40, 20, 10, 30];

  assert.deepEqual(
    selectProcesses(idle, options).map((item) => item.id),
    expected,
  );
  // The process list comes back from the OS in a different order on every refresh.
  assert.deepEqual(
    selectProcesses([...idle].reverse(), options).map((item) => item.id),
    expected,
  );
});

test("does not mutate the fetched list", () => {
  const processes = [process({ id: 1, processName: "a", cpu: 1 }), process({ id: 2, processName: "b", cpu: 2 })];
  selectProcesses(processes, options);
  assert.deepEqual(names(processes), ["a", "b"]);
});

test("filters by name without treating the query as a pattern", () => {
  const processes = [
    process({ id: 1, processName: "Notepad++" }),
    process({ id: 2, processName: "node" }),
    process({ id: 3, processName: "app (helper)" }),
  ];

  assert.deepEqual(names(selectProcesses(processes, { ...options, query: "NOTE" })), ["Notepad++"]);
  assert.deepEqual(names(selectProcesses(processes, { ...options, query: "++" })), ["Notepad++"]);
  assert.deepEqual(names(selectProcesses(processes, { ...options, query: "(" })), ["app (helper)"]);
});

test("searching paths survives regular expression characters in the query", () => {
  const processes = [process({ id: 1, processName: "clang", path: "/usr/bin/c++" })];

  for (const query of ["c++", "(", "[", "*", "\\", "a|b"]) {
    assert.doesNotThrow(() => selectProcesses(processes, { ...options, query, searchInPaths: true }), query);
  }
  assert.deepEqual(names(selectProcesses(processes, { ...options, query: "c++", searchInPaths: true })), ["clang"]);
});

test("searches the executable path on macOS and on Windows when enabled", () => {
  const processes = [
    process({ id: 1, processName: "Code Helper", path: "/Applications/Visual Studio Code.app/Contents/MacOS/Code" }),
    process({ id: 2, processName: "node", path: String.raw`C:\Program Files\nodejs\node.exe` }),
    process({ id: 3, processName: "ssh", path: "/usr/bin/ssh" }),
  ];

  assert.deepEqual(names(selectProcesses(processes, { ...options, query: "visual studio" })), []);
  assert.deepEqual(names(selectProcesses(processes, { ...options, query: "visual studio", searchInPaths: true })), [
    "Code Helper",
  ]);
  assert.deepEqual(names(selectProcesses(processes, { ...options, query: "nodejs", searchInPaths: true })), ["node"]);
});

test("searches the process id only when enabled", () => {
  const processes = [process({ id: 4321, processName: "a" }), process({ id: 99, processName: "b" })];

  assert.deepEqual(names(selectProcesses(processes, { ...options, query: "432" })), []);
  assert.deepEqual(names(selectProcesses(processes, { ...options, query: "432", searchInPid: true })), ["a"]);
});

test("matches a grouped app by its app name", () => {
  const processes = [
    process({ id: 1, processName: "Code", appName: "Visual Studio Code", type: "aggregatedApp" }),
    process({ id: 2, processName: "Code Helper", appName: "Visual Studio Code", type: "app" }),
  ];

  assert.deepEqual(names(selectProcesses(processes, { ...options, query: "visual" })), ["Code"]);
});

test("lists apps first when asked to, keeping the usage order inside each group", () => {
  const processes = [
    process({ id: 1, processName: "daemon", cpu: 50 }),
    process({ id: 2, processName: "App", cpu: 10, type: "app" }),
    process({ id: 3, processName: "worker", cpu: 30 }),
    process({ id: 4, processName: "Grouped", cpu: 20, type: "aggregatedApp" }),
  ];

  assert.deepEqual(names(selectProcesses(processes, options)), ["daemon", "worker", "Grouped", "App"]);
  assert.deepEqual(names(selectProcesses(processes, { ...options, prioritizeApps: true })), [
    "Grouped",
    "App",
    "daemon",
    "worker",
  ]);
});

test("renders one page at a time", () => {
  const processes = Array.from({ length: PAGE_SIZE * 2 + 5 }, (_, index) => process({ id: index + 1 }));

  const first = takePage(processes, PAGE_SIZE);
  assert.equal(first.items.length, PAGE_SIZE);
  assert.equal(first.items[0].id, 1);
  assert.equal(first.hasMore, true);

  const all = takePage(processes, PAGE_SIZE * 3);
  assert.equal(all.items.length, PAGE_SIZE * 2 + 5);
  assert.equal(all.hasMore, false);

  assert.deepEqual(takePage([], PAGE_SIZE), { items: [], hasMore: false });
});

test("sorts by gpu usage, falling back to cpu for processes that use none", () => {
  const processes = [
    process({ id: 1, processName: "idle", cpu: 0 }),
    process({ id: 2, processName: "game", cpu: 10, gpu: 80 }),
    process({ id: 3, processName: "compiler", cpu: 90, gpu: 0 }),
    process({ id: 4, processName: "video", cpu: 5, gpu: 30 }),
  ];

  assert.deepEqual(names(selectProcesses(processes, { ...options, sortBy: "gpu" })), [
    "game",
    "video",
    "compiler",
    "idle",
  ]);
});

test("accepts only the sort orders it knows", () => {
  assert.equal(isSortBy("gpu"), true);
  assert.equal(isSortBy("cpu"), true);
  assert.equal(isSortBy("disk"), false);
  assert.equal(isSortBy(undefined), false);
});

test("lifts not responding processes out of the list, keeping the order of both parts", () => {
  const processes = [
    process({ id: 1, processName: "busy", cpu: 50 }),
    process({ id: 2, processName: "frozen", cpu: 20, isNotResponding: true }),
    process({ id: 3, processName: "idle", cpu: 1 }),
    process({ id: 4, processName: "stuck", cpu: 0, isNotResponding: true }),
  ];
  const { notResponding, others } = splitNotResponding(selectProcesses(processes, options));

  assert.deepEqual(names(notResponding), ["frozen", "stuck"]);
  assert.deepEqual(names(others), ["busy", "idle"]);
});

test("returns the list itself when nothing is frozen", () => {
  const processes = [process({ id: 1 }), process({ id: 2 })];
  assert.equal(splitNotResponding(processes).others, processes);
});

test("a page fills the window and leaves the end of the list outside the load-more threshold", () => {
  assert.equal(VISIBLE_ROWS, 9);
  assert.equal(PAGE_SIZE, 12);

  const contentHeight = LIST_LAYOUT.sectionHeaderHeight + PAGE_SIZE * LIST_LAYOUT.rowHeight;
  assert.ok(contentHeight >= LIST_LAYOUT.viewportHeight, "one page covers the visible list");
  assert.ok(
    contentHeight - LIST_LAYOUT.viewportHeight >= LIST_LAYOUT.loadMoreThreshold,
    "the first page does not immediately ask for the second",
  );
});

test("keeps the selected row on the page when a refresh sorts it below the cutoff", () => {
  const processes = Array.from({ length: 30 }, (_, index) => process({ id: index + 1 }));
  const isSelected = (id: number) => (item: Process) => item.id === id;

  // Row 25 is far below a page of 12: it is added after the page, the rest is untouched.
  const pinned = takePage(processes, 12, isSelected(25));
  assert.deepEqual(
    pinned.items.map((item) => item.id),
    [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 25],
  );
  assert.equal(pinned.hasMore, true);

  // A selected row that is already on the page is not repeated.
  assert.equal(takePage(processes, 12, isSelected(5)).items.length, 12);
  // A selection that is not in the list at all (filtered out, process gone) adds nothing.
  assert.equal(takePage(processes, 12, isSelected(999)).items.length, 12);
  // Once every row is loaded there is nothing more to load, selection or not.
  assert.deepEqual(takePage(processes, 40, isSelected(25)), { items: processes, hasMore: false });
});

test("search shows a grouped process that matches as its own row when its group does not", () => {
  const ssh = process({ id: 301, pid: 300, processName: "ssh", path: "/usr/bin/ssh" });
  const terminal = process({
    id: 300,
    type: "aggregatedApp",
    processName: "Terminal",
    appName: "Terminal",
    childProcessIds: [301],
    childProcesses: [ssh],
  });

  assert.deepEqual(
    selectProcesses([terminal], { ...options, query: "ssh" }).map((row) => row.id),
    [301],
  );
  assert.deepEqual(
    selectProcesses([terminal], { ...options, query: "terminal" }).map((row) => row.id),
    [300],
  );
});
