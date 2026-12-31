import * as assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { EventEmitter } from "node:events";
import { resolve } from "node:path";
import { test } from "node:test";
import { ignoreRequestTimeouts, isRequestTimeout } from "../src/utils/render-timeout";

test("recognizes the timeout Raycast raises when its window answers a request late", () => {
  assert.equal(isRequestTimeout(new Error("Request timeout after 5000ms")), true);
  assert.equal(isRequestTimeout({ message: "Request timeout after 5000ms" }), true);

  assert.equal(isRequestTimeout(new Error("Request timeout after 5000ms: something else")), false);
  assert.equal(isRequestTimeout(new Error("spawn powershell ENOENT")), false);
  assert.equal(isRequestTimeout("Request timeout after 5000ms"), false);
  assert.equal(isRequestTimeout(undefined), false);
  assert.equal(isRequestTimeout(null), false);
});

test("drops late-answer rejections before they reach the listener that ends the command", () => {
  const emitter = new EventEmitter();
  const seen: unknown[] = [];
  emitter.on("unhandledRejection", (reason) => seen.push(reason));
  ignoreRequestTimeouts(emitter);

  const handled = emitter.emit("unhandledRejection", new Error("Request timeout after 5000ms"), Promise.resolve());

  assert.equal(handled, true, "reported as handled, so Node does not escalate it either");
  assert.deepEqual(seen, []);
});

test("lets every other rejection and event through unchanged", () => {
  const emitter = new EventEmitter();
  const rejections: unknown[] = [];
  const exits: unknown[] = [];
  emitter.on("unhandledRejection", (reason) => rejections.push(reason));
  emitter.on("exit", (code) => exits.push(code));
  ignoreRequestTimeouts(emitter);

  const failure = new Error("Cannot read properties of undefined");
  assert.equal(emitter.emit("unhandledRejection", failure, Promise.resolve()), true);
  assert.equal(emitter.emit("exit", 3), true);
  assert.equal(emitter.emit("nobody-listens"), false);

  assert.deepEqual(rejections, [failure]);
  assert.deepEqual(exits, [3]);
});

test("installing it twice still delivers other rejections once", () => {
  const emitter = new EventEmitter();
  const rejections: unknown[] = [];
  emitter.on("unhandledRejection", (reason) => rejections.push(reason));
  ignoreRequestTimeouts(emitter);
  ignoreRequestTimeouts(emitter);

  emitter.emit("unhandledRejection", new Error("boom"), Promise.resolve());
  emitter.emit("unhandledRejection", new Error("Request timeout after 5000ms"), Promise.resolve());

  assert.equal(rejections.length, 1);
});

/**
 * The tests above use a stand-in emitter. This one checks the part that only a real
 * process can show: that Node itself leaves the process alive once the guard has reported
 * the rejection as handled, and still ends it for any other rejection.
 */
function runWithUnhandledRejection(mode: "guarded" | "unguarded", message: string) {
  const script = `
    const [mode, message] = process.argv.slice(1);
    if (mode === "guarded") require("./src/utils/render-timeout.ts").ignoreRequestTimeouts();
    Promise.reject(new Error(message));
    setTimeout(() => console.log("still running"), 50);
  `;
  return spawnSync(process.execPath, ["--import", "tsx", "-e", script, mode, message], {
    cwd: resolve(__dirname, ".."),
    encoding: "utf8",
  });
}

test("a real process survives a late-answer rejection only with the guard installed", () => {
  const guarded = runWithUnhandledRejection("guarded", "Request timeout after 5000ms");
  assert.equal(guarded.status, 0, guarded.stderr);
  assert.match(guarded.stdout, /still running/);

  const unguarded = runWithUnhandledRejection("unguarded", "Request timeout after 5000ms");
  assert.notEqual(unguarded.status, 0, "without the guard the same rejection ends the process");
  assert.doesNotMatch(unguarded.stdout, /still running/);
});

test("a real process still ends on any other unhandled rejection", () => {
  const result = runWithUnhandledRejection("guarded", "spawn powershell ENOENT");
  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /spawn powershell ENOENT/);
  assert.doesNotMatch(result.stdout, /still running/);
});
