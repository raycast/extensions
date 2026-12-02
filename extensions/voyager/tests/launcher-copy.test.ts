import assert from "node:assert/strict";
import { test } from "node:test";
import { resolveAddress } from "../src/lib/voyager/address.ts";
import { failureCopy } from "../src/lib/voyager/copy.ts";
import { openAppLink, openVoyagerApp } from "../src/lib/voyager/launcher.ts";

const address = resolveAddress("dev", "/Users/t");

test("opening the app and app links brings them to the front", async () => {
  const calls: string[][] = [];
  const run = async (_file: string, args: string[]) => {
    calls.push(args);
    return false;
  };
  assert.equal(await openVoyagerApp(address, run), false);
  assert.equal(await openAppLink(address, "voyager-dev://open?url=x", run), false);
  assert.deepEqual(calls, [
    ["-b", "fm.voyager.Voyager.dev"],
    ["-b", "fm.voyager.Voyager.dev", "voyager-dev://open?url=x"],
  ]);
});

test("failure copy", () => {
  assert.deepEqual(failureCopy({ kind: "unreachable" }), {
    title: "Couldn't Connect to Voyager",
    description: "Open Voyager, then try again.",
    offersOpenVoyager: true,
  });
  assert.equal(failureCopy({ kind: "setup_required" }).title, "Finish Setting Up Voyager");
  assert.equal(
    failureCopy({ kind: "update_app" }).description,
    "This command needs a newer Voyager. Update Voyager, then try again.",
  );
  const extension = failureCopy({ kind: "update_extension" });
  assert.equal(extension.title, "Update the Extension");
  assert.equal(extension.offersOpenVoyager, false);
  const loadFailure = failureCopy({ kind: "failed", retryable: true });
  assert.equal(loadFailure.title, "Couldn’t Load This List");
  assert.equal(loadFailure.offersOpenVoyager, false);
  assert.equal(loadFailure.offersRetry, true);
});
test("only confirmed Full Disk Access failures offer System Settings, and missing folders have no retry", () => {
  const access = failureCopy({ kind: "full_disk_access_required" });
  assert.equal(access.title, "Voyager Needs Full Disk Access");
  assert.equal(access.offersOpenSettings, true);
  assert.equal(access.offersRetry, true);
  assert.match(access.description, /Full Disk Access/);

  const folderFailures = [
    ["location_permission_denied", "Voyager Doesn’t Have Access to This Folder"],
    ["location_offline", "This Location Is Offline"],
    ["drive_disconnected", "This Drive Is Disconnected"],
    ["folder_timed_out", "Voyager Took Too Long to Load This Folder"],
    ["location_unavailable", "Couldn’t Load This Folder"],
    ["folder_load_failed", "Couldn’t Load This Folder"],
  ] as const;
  for (const [kind, title] of folderFailures) {
    const failure = failureCopy({ kind });
    assert.equal(failure.title, title);
    assert.equal(failure.offersOpenSettings, undefined);
    assert.equal(failure.offersRetry, true);
  }

  const missing = failureCopy({ kind: "folder_missing" });
  assert.equal(missing.title, "This Folder Couldn’t Be Found");
  assert.equal(missing.offersRetry, undefined);
});
