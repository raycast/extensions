import * as assert from "node:assert/strict";
import { test } from "node:test";
import { createWindowsGroupKeyResolver, groupRelatedProcesses } from "../src/utils/process-grouping";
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

test("groups app helpers into the main app process", () => {
  const grouped = groupRelatedProcesses([
    process({
      id: 100,
      pid: 1,
      cpu: 2,
      mem: 100,
      type: "app",
      path: "/Applications/Notion.app/Contents/MacOS/Notion",
      processName: "Notion",
      appName: "Notion",
    }),
    process({
      id: 101,
      pid: 100,
      cpu: 1.25,
      mem: 50,
      type: "app",
      path: "/Applications/Notion.app/Contents/Frameworks/Notion Helper.app/Contents/MacOS/Notion Helper",
      processName: "Notion Helper",
      appName: "Notion Helper",
    }),
    process({
      id: 102,
      pid: 100,
      cpu: 0.75,
      mem: 25,
      type: "app",
      path: "/Applications/Notion.app/Contents/Frameworks/Notion Helper (Renderer).app/Contents/MacOS/Notion Helper (Renderer)",
      processName: "Notion Helper (Renderer)",
      appName: "Notion Helper (Renderer)",
    }),
    process({
      id: 200,
      pid: 1,
      cpu: 10,
      mem: 500,
      type: "binary",
      path: "/usr/bin/ssh",
      processName: "ssh",
    }),
  ]);

  assert.equal(grouped.length, 2);

  const notion = grouped.find((item) => item.processName === "Notion");
  assert.ok(notion);
  assert.equal(notion.type, "aggregatedApp");
  assert.equal(notion.cpu, 4);
  assert.equal(notion.mem, 175);
  assert.equal(notion.childProcessCount, 2);
  assert.deepEqual(notion.childProcessIds, [101, 102]);

  assert.ok(grouped.some((item) => item.processName === "ssh"));
});

const SPOTIFY = String.raw`C:\Users\me\AppData\Roaming\Spotify\Spotify.exe`;
const NODE = String.raw`C:\Program Files\nodejs\node.exe`;

test("windows groups an app with the helpers it spawned", () => {
  const processes = [
    process({ id: 500, pid: 42, path: SPOTIFY, processName: "Spotify" }),
    process({ id: 501, pid: 500, path: SPOTIFY, processName: "Spotify" }),
    process({ id: 502, pid: 501, path: SPOTIFY, processName: "Spotify" }),
  ];
  const resolve = createWindowsGroupKeyResolver(processes);
  const keys = processes.map(resolve);

  assert.equal(new Set(keys).size, 1);
  assert.ok(keys[0]?.endsWith("#500"));
});

test("windows keeps unrelated instances of the same executable apart", () => {
  const processes = [
    process({ id: 600, pid: 10, path: NODE, processName: "node" }),
    process({ id: 601, pid: 11, path: NODE, processName: "node" }),
    process({ id: 602, pid: 12, path: NODE, processName: "node" }),
  ];
  const resolve = createWindowsGroupKeyResolver(processes);

  assert.equal(new Set(processes.map(resolve)).size, 3);
});

test("windows ignores processes with no path and survives a parent cycle", () => {
  const processes = [
    process({ id: 700, pid: 701, path: NODE, processName: "node" }),
    process({ id: 701, pid: 700, path: NODE, processName: "node" }),
    process({ id: 702, pid: 0, path: "", processName: "protected" }),
  ];
  const resolve = createWindowsGroupKeyResolver(processes);

  assert.equal(resolve(processes[2]), undefined);
  assert.ok(resolve(processes[0]));
});

test("a grouped app is not responding when any of its processes is, and adds up their gpu usage", () => {
  const member = (id: number, overrides: Partial<Process>) =>
    process({
      id,
      pid: id === 100 ? 1 : 100,
      type: "app",
      path: "/Applications/Notion.app/Contents/MacOS/Notion",
      processName: id === 100 ? "Notion" : "Notion Helper",
      ...overrides,
    });

  const [frozen] = groupRelatedProcesses([member(100, { gpu: 10 }), member(101, { isNotResponding: true, gpu: 35 })]);
  assert.equal(frozen.isNotResponding, true);
  assert.equal(frozen.gpu, 45);

  const [healthy] = groupRelatedProcesses([member(100, {}), member(101, {})]);
  assert.equal(healthy.isNotResponding, undefined);
  assert.equal(healthy.gpu, undefined, "gpu stays unset when it was not read");
});

test("groups external helpers spawned outside an app bundle via responsiblePid", () => {
  const grouped = groupRelatedProcesses([
    process({
      id: 100,
      pid: 1,
      cpu: 1.5,
      mem: 1024,
      type: "app",
      path: "/Applications/Docker.app/Contents/MacOS/com.docker.backend",
      processName: "com.docker.backend",
      appName: "Docker",
      responsiblePid: 100,
    }),
    process({
      id: 101,
      pid: 1,
      cpu: 25,
      mem: 4_194_304,
      type: "binary",
      path: "/System/Library/Frameworks/Virtualization.framework/Versions/A/XPCServices/com.apple.Virtualization.VirtualMachine.xpc/Contents/MacOS/com.apple.Virtualization.VirtualMachine",
      processName: "com.apple.Virtualization.VirtualMachine",
      responsiblePid: 100,
    }),
  ]);

  assert.equal(grouped.length, 1);
  assert.equal(grouped[0].id, 100);
  assert.equal(grouped[0].type, "aggregatedApp");
  assert.equal(grouped[0].appName, "Docker");
  assert.equal(grouped[0].mem, 4_195_328);
  assert.equal(grouped[0].childProcessCount, 1);
  assert.deepEqual(grouped[0].childProcessIds, [101]);
});

test("groups multi-process non-app binaries under their responsible owner and keeps singletons ungrouped", () => {
  const grouped = groupRelatedProcesses([
    process({
      id: 200,
      pid: 1,
      cpu: 2,
      mem: 500,
      type: "binary",
      path: "/usr/local/bin/claude",
      processName: "claude",
      responsiblePid: 200,
    }),
    process({
      id: 201,
      pid: 200,
      cpu: 1,
      mem: 250,
      type: "binary",
      path: "/opt/homebrew/bin/node",
      processName: "node",
      responsiblePid: 200,
    }),
    process({
      id: 300,
      pid: 1,
      cpu: 0.5,
      mem: 100,
      type: "binary",
      path: "/usr/bin/ssh",
      processName: "ssh",
      responsiblePid: 300,
    }),
  ]);

  assert.equal(grouped.length, 2);

  const claude = grouped.find((item) => item.id === 200);
  assert.ok(claude);
  assert.equal(claude.type, "aggregatedApp");
  assert.equal(claude.mem, 750);
  assert.equal(claude.childProcessCount, 1);
  assert.deepEqual(claude.childProcessIds, [201]);
  // A group led by a standalone program is not narrowed: Kill still ends its workers.
  assert.equal(claude.killChildProcessIds, undefined);

  const ssh = grouped.find((item) => item.id === 300);
  assert.ok(ssh);
  assert.equal(ssh.type, "binary");
});

test("keeps separate app bundles distinct and survives responsiblePid cycles", () => {
  const grouped = groupRelatedProcesses([
    process({
      id: 400,
      pid: 1,
      type: "app",
      path: "/Applications/Host.app/Contents/MacOS/Host",
      processName: "Host",
      appName: "Host",
      responsiblePid: 400,
    }),
    process({
      id: 401,
      pid: 400,
      type: "app",
      path: "/Applications/Child.app/Contents/MacOS/Child",
      processName: "Child",
      appName: "Child",
      responsiblePid: 400,
    }),
    process({
      id: 500,
      pid: 1,
      type: "binary",
      path: "/usr/bin/loop-a",
      processName: "loop-a",
      responsiblePid: 501,
    }),
    process({
      id: 501,
      pid: 500,
      type: "binary",
      path: "/usr/bin/loop-b",
      processName: "loop-b",
      responsiblePid: 500,
    }),
  ]);

  assert.equal(grouped.length, 4);
  assert.equal(grouped.find((item) => item.id === 400)?.type, "app");
  assert.equal(grouped.find((item) => item.id === 401)?.type, "app");
});

test("a terminal group keeps its commands out of the processes that Kill and Restart end", () => {
  const grouped = groupRelatedProcesses([
    process({
      id: 300,
      pid: 1,
      type: "app",
      path: "/System/Applications/Utilities/Terminal.app/Contents/MacOS/Terminal",
      processName: "Terminal",
      appName: "Terminal",
    }),
    process({
      id: 301,
      pid: 300,
      path: "/usr/bin/ssh",
      processName: "ssh",
      responsiblePid: 300,
    }),
    process({
      id: 302,
      pid: 1,
      path: "/System/Library/PrivateFrameworks/Example.framework/XPCServices/Example.xpc/Contents/MacOS/Example",
      processName: "Example",
      responsiblePid: 300,
    }),
  ]);

  assert.equal(grouped.length, 1);
  assert.deepEqual(grouped[0].childProcessIds, [301, 302]);
  assert.deepEqual(grouped[0].killChildProcessIds, [302]);
  assert.deepEqual(
    grouped[0].childProcesses?.map((child) => child.id),
    [301, 302],
  );
});
