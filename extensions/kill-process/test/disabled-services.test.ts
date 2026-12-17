import * as assert from "node:assert/strict";
import { test } from "node:test";
import {
  DisabledService,
  matchesDisabledService,
  parseDisabledServices,
  reconcileDisabledServices,
  recordDisabledService,
  removeDisabledService,
} from "../src/utils/disabled-services";

const HASH = "a".repeat(64);
const ovr: DisabledService = {
  name: "OVRService",
  displayName: "Oculus VR Runtime Service",
  restoreTo: "Automatic",
  pathHash: HASH,
};

test("brings back the services it stored", () => {
  assert.deepEqual(parseDisabledServices(JSON.stringify([ovr])), [ovr]);
});

test("returns nothing for a missing or damaged record and repairs incomplete entries", () => {
  assert.deepEqual(parseDisabledServices(undefined), []);
  assert.deepEqual(parseDisabledServices(""), []);
  assert.deepEqual(parseDisabledServices("{not json"), []);
  assert.deepEqual(parseDisabledServices(JSON.stringify({ name: "x" })), []);
  assert.deepEqual(
    parseDisabledServices(JSON.stringify([null, {}, { name: "" }, { name: "Svc", restoreTo: "Bogus" }])),
    [{ name: "Svc", displayName: "Svc", restoreTo: "Manual" }],
  );
});

test("keeps a service once however often and in whatever case it was stored", () => {
  const stored = JSON.stringify([ovr, { ...ovr, name: "ovrservice", restoreTo: "Manual" }]);

  assert.deepEqual(parseDisabledServices(stored), [ovr]);
});

test("drops a path hash that is not one, so it can never reach a script", () => {
  const [service] = parseDisabledServices(JSON.stringify([{ ...ovr, pathHash: "'; Remove-Item x; '" }]));

  assert.equal(service.pathHash, undefined);
  assert.equal(service.name, "OVRService");
});

test("keeps the first entry while the service is still disabled", () => {
  const again = { ...ovr, name: "ovrservice", restoreTo: "Disabled" as const };

  // Disabled a second time: what to go back to is still the mode from before the first time.
  assert.deepEqual(recordDisabledService([ovr], again, "Disabled"), [ovr]);
});

test("replaces a stale entry when the service was enabled again elsewhere", () => {
  // Enabled in the Services console as manual, then disabled from here again.
  const now = { ...ovr, restoreTo: "Manual" as const };

  assert.deepEqual(recordDisabledService([ovr], now, "Manual"), [now]);
  assert.deepEqual(recordDisabledService([], ovr, "Automatic"), [ovr]);
});

test("removes a service whatever the case of its name", () => {
  assert.deepEqual(removeDisabledService([ovr], "OVRSERVICE"), []);
  assert.deepEqual(removeDisabledService([ovr], "Other"), [ovr]);
});

test("forgets services Windows no longer shows as disabled, and keeps the ones it was not asked about", () => {
  const other: DisabledService = { name: "Other", displayName: "Other", restoreTo: "Manual" };
  const unasked: DisabledService = { name: "bad'name", displayName: "Odd", restoreTo: "Manual" };
  const gone: DisabledService = { name: "Gone", displayName: "Gone", restoreTo: "Manual" };

  const kept = reconcileDisabledServices(
    [ovr, other, unasked, gone],
    [
      { name: "ovrservice", exists: true, startMode: "Disabled", isRunning: false },
      { name: "Other", exists: true, startMode: "Automatic", isRunning: true },
      { name: "Gone", exists: false, startMode: "Other", isRunning: false },
    ],
  );

  assert.deepEqual(kept, [ovr, unasked]);
});

test("finds a disabled service by either of its names", () => {
  assert.equal(matchesDisabledService(ovr, ""), true);
  assert.equal(matchesDisabledService(ovr, " oculus "), true);
  assert.equal(matchesDisabledService(ovr, "ovrs"), true);
  assert.equal(matchesDisabledService(ovr, "steam"), false);
});

test("leaves alone what was changed after Windows was asked", () => {
  // The answer below is older than the entry: the service was disabled from here while the
  // question was still pending, so "Automatic" describes it before that, not now.
  const statuses = [{ name: "OVRService", exists: true, startMode: "Automatic" as const, isRunning: true }];

  assert.deepEqual(reconcileDisabledServices([ovr], statuses), []);
  assert.deepEqual(reconcileDisabledServices([ovr], statuses, new Set(["ovrservice"])), [ovr]);
});
