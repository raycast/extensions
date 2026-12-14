
import test from "node:test";
import assert from "node:assert/strict";
import { regionalRedirect, validateRedirect } from "../src/oauth.mjs";
import { request } from "../src/transport.mjs";
test("Store OAuth only accepts the English package and resource", async () => {
 const callback = "https://raycast.com/redirect?packageName=550w-media";
 assert.equal(regionalRedirect("global"), callback);
 assert.throws(() => validateRedirect(callback + "-cn", "global"));
 assert.throws(() => regionalRedirect("cn"));
 await assert.rejects(request("taskDetail", {mode:"oauth",region:"cn"}, {taskId:"test"}), /Invalid region/);
});
