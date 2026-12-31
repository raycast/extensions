import assert from "node:assert/strict";
import test from "node:test";

import { claudeAccountKey, clinePassAccountKey } from "./account-keys.ts";

test("Claude pins survive profile reordering and distinguish organizations and users", () => {
  const identity = {
    accountUuid: "user",
    organizationUuid: "org",
    email: "alex@example.com",
    displayName: "Alex",
    organizationName: "Work",
  };
  const id = "claude-home-0-work";
  const original = claudeAccountKey({ identity, id });
  assert.equal(original, claudeAccountKey({ identity, id: "claude-home-1-work" }));
  assert.notEqual(original, claudeAccountKey({ identity: { ...identity, organizationUuid: "other" }, id }));
  assert.notEqual(original, claudeAccountKey({ identity: { ...identity, accountUuid: "other" }, id }));
  assert.equal(claudeAccountKey({ identity: null, id }), id);
});

test("ClinePass pins follow the actual user after a credential fallback", () => {
  const local = { source: "local" as const, id: "clinepass-auto", userId: "usr-work" };
  const work = clinePassAccountKey(local, null);
  assert.equal(work, clinePassAccountKey(local, { userId: "usr-work" }));
  const personal = clinePassAccountKey(local, { userId: "usr-personal" });
  assert.notEqual(work, personal);
  assert.equal(personal, clinePassAccountKey({ ...local, userId: "usr-personal", source: "providers" }, null));
});
