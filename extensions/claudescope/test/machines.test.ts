import assert from "node:assert/strict";
import { test } from "node:test";
import { syncedMachineLabel } from "../src/lib/machines";

const THIS_MAC = "11111111-aaaa-4aaa-8aaa-111111111111";
const LAPTOP = "22222222-bbbb-4bbb-8bbb-222222222222";

const local = { machineId: THIS_MAC, machineName: "This Mac", isLocal: true, cwd: "/a" };
const remote = { machineId: LAPTOP, machineName: "Laptop", isLocal: false, cwd: "/b" };

test("names the machine of a synced session, whichever project shows which machine is local", () => {
  const projects = [{}, { sources: [] }, { sources: [remote] }, { sources: [local] }];
  assert.equal(syncedMachineLabel({ machineId: LAPTOP, machineName: "Laptop" }, projects), "Laptop");
});

test("shows no name for a session of this Mac or without a machine", () => {
  const projects = [{ sources: [local, remote] }];
  assert.equal(syncedMachineLabel({ machineId: THIS_MAC, machineName: "This Mac" }, projects), undefined);
  assert.equal(syncedMachineLabel({}, projects), undefined);
});

test("a machine without a name of its own shows the start of its id", () => {
  const projects = [{ sources: [local, remote] }];
  for (const machineName of [undefined, "", LAPTOP]) {
    assert.equal(syncedMachineLabel({ machineId: LAPTOP, machineName }, projects), "22222222");
  }
});

test("shows no name when the projects do not tell which machine is this one", () => {
  const session = { machineId: THIS_MAC, machineName: "This Mac" };
  assert.equal(syncedMachineLabel(session, []), undefined, "no projects");
  assert.equal(syncedMachineLabel(session, [{}]), undefined, "no sources");
  // This Mac has no source until ClaudeScope has indexed a session of its own.
  assert.equal(syncedMachineLabel(session, [{ sources: [remote] }]), undefined, "no local source");
});

test("names a machine that is known to be another one", () => {
  const session = { machineId: LAPTOP, machineName: "Laptop" };
  assert.equal(syncedMachineLabel(session, [{ sources: [remote] }]), "Laptop", "listed as not local");
  assert.equal(syncedMachineLabel(session, [{ sources: [local] }]), "Laptop", "not listed, but this Mac is");
});
