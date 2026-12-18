import assert from "node:assert/strict";
import test from "node:test";

import { checkAntigravityCredentials } from "../antigravity/credential-check.ts";
import { AntigravityProbeError } from "../antigravity/probe.ts";
import { withCredentialStatus } from "./format.ts";

test("Antigravity never equates process identity or unavailable credentials with a verified account", async () => {
  const oauth = async () => ({ token: { access_token: "access", refresh_token: "refresh" } });
  const running = async () => ({ pid: 1, csrfToken: "csrf", extensionPort: null, command: "server" });
  const stopped = async (): Promise<never> => {
    throw new AntigravityProbeError("not_running", "Stopped");
  };
  const failed = async (): Promise<never> => {
    throw new Error("Process lookup failed");
  };
  assert.deepEqual(await checkAntigravityCredentials(running, oauth), { status: "unverified" });
  assert.deepEqual(await checkAntigravityCredentials(failed, oauth), { status: "unverified" });
  assert.equal((await checkAntigravityCredentials(stopped, oauth)).status, "authenticated");
  assert.deepEqual(await checkAntigravityCredentials(stopped, async () => null), { status: "unverified" });
});

test("unverified cache remains visible with an explicit account warning", () => {
  const accessory = { text: "$75", tooltip: "Remaining credits" };
  assert.deepEqual(withCredentialStatus(accessory), accessory);
  const unverified = withCredentialStatus(accessory, "unverified");
  assert.match(unverified.text, /\$75.*Account unverified/);
  assert.match(unverified.tooltip, /account couldn't be checked/);
});
