import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import test from "node:test";
import {
  copyCaptureText,
  copyScreenshot,
  createLatestSearch,
  decodeSearch,
  openSavedCapture,
  quickLookPath,
  requireSnaplog,
  revealCapture,
  runProcess,
  searchArguments,
} from "../src/snaplog.ts";

const fixture = JSON.parse(await readFile(new URL("./search.json", import.meta.url), "utf8"));
const fixtureText = JSON.stringify(fixture);
const capture = fixture.captures[0];

test("search keeps one literal query argument, including an empty query for recent screenshots", () => {
  assert.deepEqual(searchArguments("refund in June"), ["search", "--json", "--limit", "20", "--", "refund in June"]);
  assert.deepEqual(searchArguments(""), ["search", "--json", "--limit", "20", "--", ""]);
});

test("finds the bundled CLI in Applications and reports a missing app", () => {
  const globalPath = "/Applications/Snaplog.app/Contents/Resources/bin/snaplog";
  const localPath = "/Users/example/Applications/Snaplog.app/Contents/Resources/bin/snaplog";
  const found = requireSnaplog((path) => path === localPath, "/Users/example");
  assert.equal(found, localPath);
  assert.throws(() => requireSnaplog(() => false, "/Users/example"), /Snaplog wasn't found/);
  assert.equal(
    requireSnaplog((path) => path === globalPath, "/Users/example"),
    globalPath,
  );
});

test("decodes ordered results, excerpts, annotations, and the untruncated total", () => {
  const reply = decodeSearch(fixtureText);
  assert.equal(reply.totalMatches, 27);
  assert.deepEqual(
    reply.captures.map((item) => item.htmlPath),
    fixture.captures.map((item) => item.htmlPath),
  );
  assert.equal(reply.captures[0].excerpt, fixture.captures[0].excerpt);
  assert.equal(reply.captures[2].note, fixture.captures[2].note);
  assert.deepEqual(reply.captures[2].tags, fixture.captures[2].tags);
});

test("cancels an older search and returns only the latest response", async () => {
  const requests = [];
  const latest = createLatestSearch(() => {
    let resolve;
    let reject;
    const promise = new Promise((yes, no) => {
      resolve = yes;
      reject = no;
    });
    const request = {
      promise,
      cancelled: false,
      resolve,
      cancel() {
        this.cancelled = true;
        reject(new Error("Search cancelled."));
      },
    };
    requests.push(request);
    return request;
  });

  const oldResult = latest.run("older query");
  const currentResult = latest.run("newer query");
  assert.equal(requests[0].cancelled, true);
  assert.equal(await oldResult, undefined);
  requests[1].resolve(fixtureText);
  assert.deepEqual(await currentResult, decodeSearch(fixtureText));
  latest.cancel();
});

test("turns JSON stderr into a readable error and caps a process call", async () => {
  let options;
  const execute = (_file, _args, passedOptions, callback) => {
    options = passedOptions;
    queueMicrotask(() =>
      callback(Object.assign(new Error("exit 1"), { code: 1 }), "", '{"error":"Snaplog is not running."}'),
    );
    return { kill: () => true };
  };
  const request = runProcess("/Applications/Snaplog.app/Contents/Resources/bin/snaplog", ["search"], execute);
  await assert.rejects(request.promise, /Snaplog is not running/);
  assert.equal(options.timeout, 10_000);
  assert.equal(options.maxBuffer, 2 * 1024 * 1024);
});

test("opens the saved page and reveals the PNG or its HTML fallback", async () => {
  const opened = [];
  const revealed = [];
  await openSavedCapture(
    capture,
    () => true,
    async (path) => opened.push(path),
  );
  await assert.rejects(
    openSavedCapture(
      capture,
      () => false,
      async () => {},
    ),
    /page could not be found/,
  );
  assert.deepEqual(opened, [capture.htmlPath]);

  assert.equal(
    quickLookPath(capture, (path) => path === capture.pngPath),
    capture.pngPath,
  );
  assert.equal(
    quickLookPath(capture, (path) => path === capture.htmlPath),
    capture.htmlPath,
  );
  assert.equal(
    quickLookPath(capture, () => false),
    undefined,
  );

  await revealCapture(
    capture,
    (path) => path === capture.pngPath,
    async (path) => revealed.push(path),
  );
  await revealCapture(
    capture,
    (path) => path === capture.htmlPath,
    async (path) => revealed.push(path),
  );
  assert.deepEqual(revealed, [capture.pngPath, capture.htmlPath]);
  await assert.rejects(
    revealCapture(
      capture,
      () => false,
      async () => {},
    ),
    /could not be found/,
  );
});

test("copies the screenshot via Snaplog and copies only nonempty full text", async () => {
  const calls = [];
  await copyScreenshot(capture.htmlPath, async (args) => {
    calls.push(args);
    return '{"pngPath":"fixture.png"}';
  });
  assert.deepEqual(calls[0], ["copy", "--json", "--", capture.htmlPath]);

  const copied = [];
  const text = "Complete OCR text\nwith later lines.";
  const hadText = await copyCaptureText(
    capture.htmlPath,
    async (args) => {
      calls.push(args);
      return JSON.stringify({ capture: { text } });
    },
    async (value) => copied.push(value),
  );
  assert.equal(hadText, true);
  assert.deepEqual(calls[1], ["show", "--json", "--", capture.htmlPath]);
  assert.deepEqual(copied, [text]);

  const noText = await copyCaptureText(
    capture.htmlPath,
    async () => '{"capture":{"text":""}}',
    async (value) => copied.push(value),
  );
  assert.equal(noText, false);
  await assert.rejects(
    copyCaptureText(
      capture.htmlPath,
      async () => '{"error":"Snaplog could not read the screenshot."}',
      async () => {},
    ),
    /Snaplog could not read the screenshot/,
  );
  assert.deepEqual(copied, [text]);
});
