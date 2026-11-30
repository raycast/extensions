import assert from "node:assert/strict";
import { test } from "node:test";
import { createDefaultConfig } from "./defaults";
import {
  applyProfile,
  builtinProfiles,
  createUserProfile,
  deleteProfileIfConfirmed,
  duplicateProfile,
  findMatchingProfile,
  profileFromActiveMode,
  renameProfile,
  updateProfile,
  validateProfileList,
} from "./profiles";

const FIRST = "00000000-0000-4000-8000-000000000001";
const SECOND = "00000000-0000-4000-8000-000000000002";
const THIRD = "00000000-0000-4000-8000-000000000003";

test("profiles can be created, edited, renamed, duplicated, deleted, and applied", () => {
  const initial = createUserProfile([], profileFromActiveMode(createDefaultConfig(), "Work", FIRST));
  assert.equal(initial.ok, true);
  if (!initial.ok) {
    return;
  }
  const renamed = renameProfile(initial.profiles, FIRST, "Office");
  assert.equal(renamed.ok, true);
  if (!renamed.ok) {
    return;
  }
  assert.equal(renamed.profiles[0]?.name, "Office");
  const edited = updateProfile(renamed.profiles, {
    ...renamed.profiles[0]!,
    random: { ...renamed.profiles[0]!.random!, length: 24 },
  });
  assert.equal(edited.ok, true);
  if (!edited.ok) {
    return;
  }
  const copy = duplicateProfile(edited.profiles, FIRST, SECOND);
  assert.equal(copy.ok, true);
  if (!copy.ok) {
    return;
  }
  assert.equal(copy.profiles.length, 2);
  assert.notEqual(copy.profiles[1]?.id, FIRST);
  const removed = deleteProfileIfConfirmed(copy.profiles, SECOND, true);
  assert.equal(removed.ok, true);
  if (!("profiles" in removed) || !removed.ok) {
    return;
  }
  assert.equal(removed.profiles.length, 1);
  const cancelled = deleteProfileIfConfirmed(removed.profiles, FIRST, false);
  assert.equal(cancelled.ok, false);
  if ("reason" in cancelled) {
    assert.equal(cancelled.reason, "cancelled");
  }

  const saved = createDefaultConfig();
  saved.memorable.wordCount = 8;
  const profile = edited.profiles[0]!;
  const applied = applyProfile(saved, profile);
  assert.equal(applied.type, "random");
  assert.equal(applied.random.length, 24);
  assert.equal(applied.memorable.wordCount, 8);
  assert.notEqual(applied.random, profile.random);
  assert.notEqual(applied.memorable, saved.memorable);
  applied.random.length = 4;
  assert.equal(profile.random?.length, 24);
  assert.equal(saved.memorable.wordCount, 8);
});

test("rejects duplicate names, reserved ids, and invalid configurations", () => {
  const first = profileFromActiveMode(createDefaultConfig(), "Work", FIRST);
  const created = createUserProfile([], first);
  assert.equal(created.ok, true);
  if (!created.ok) {
    return;
  }
  const duplicate = createUserProfile(created.profiles, profileFromActiveMode(createDefaultConfig(), " work ", SECOND));
  assert.equal(duplicate.ok, false);
  const builtinName = createUserProfile(created.profiles, profileFromActiveMode(createDefaultConfig(), "PIN", THIRD));
  assert.equal(builtinName.ok, false);
  const reserved = validateProfileList([{ ...first, id: "builtin:custom" }]);
  assert.equal(reserved.ok, false);
  const bothModes = validateProfileList([{ ...first, memorable: createDefaultConfig().memorable }]);
  assert.equal(bothModes.ok, false);
  const invalid = createUserProfile(created.profiles, {
    id: THIRD,
    name: "Broken",
    type: "random",
    random: { ...createDefaultConfig().random, length: 3 },
  });
  assert.equal(invalid.ok, false);
  assert.equal(JSON.stringify(invalid).includes("password"), false);
});

test("built-in profiles are copies and do not share generator state", () => {
  const first = builtinProfiles();
  const second = builtinProfiles();
  assert.notEqual(first[0], second[0]);
  assert.notEqual(first[0]?.random, second[0]?.random);
  if (first[0]?.random) {
    first[0].random.length = 99;
  }
  assert.equal(builtinProfiles()[0]?.random?.length, 20);
  const match = findMatchingProfile(createDefaultConfig(), builtinProfiles());
  assert.equal(match?.id, "builtin:strong-random");
  const builtinDelete = deleteProfileIfConfirmed(first, "builtin:pin", true);
  assert.equal(builtinDelete.ok, false);
});
