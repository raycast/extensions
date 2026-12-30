import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { PassThrough } from "node:stream";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import {
  assertHelperReadable,
  attachCappedLineReader,
  controlResultPresentation,
  controlSuccessTitle,
  formatTimeoutMessage,
  HELPER_MISSING_CODE,
  HELPER_MISSING_MESSAGE,
  HELPER_MISSING_TITLE,
  helperLaunchArgs,
  MAX_STDOUT_LINE_BYTES,
  prefixStripHelperOutput,
  resolveHelperPath,
  TIMEOUT_CODE,
  TIMEOUT_MESSAGE,
  TIMEOUT_TITLE,
} from "../src/helper.ts";
import { titleFor } from "../src/errors.ts";
import { IkunaMcpError } from "../src/mcp.ts";

const assetsPath = join(fileURLToPath(new URL(".", import.meta.url)), "..", "assets");

describe("bundled helper launch", () => {
  it("resolves ikuna-mcp 0.2.1 under assets", () => {
    const helperPath = resolveHelperPath(assetsPath);
    const packageJson = JSON.parse(readFileSync(join(helperPath, "..", "..", "package.json"), "utf8")) as {
      version: string;
      license: string;
    };
    assert.equal(packageJson.version, "0.2.1");
    assert.equal(packageJson.license, "MIT");
    assert.match(helperPath, /assets\/ikuna-mcp\/bin\/ikuna-mcp\.mjs$/);
  });

  it("launches with process.execPath and the bundled script", () => {
    const helperPath = "/tmp/assets/ikuna-mcp/bin/ikuna-mcp.mjs";
    assert.deepEqual(helperLaunchArgs(process.execPath, helperPath), {
      command: process.execPath,
      args: [helperPath],
    });
  });
});

describe("timeout copy", () => {
  it("uses the Release & Docs timeout title and message", () => {
    assert.equal(TIMEOUT_TITLE, "Ikuna Didn't Respond");
    assert.equal(
      TIMEOUT_MESSAGE,
      "Ikuna didn't respond within 30 seconds. Make sure Ikuna is open, then try again. If it keeps happening, the details below can help us find the cause.",
    );
    assert.equal(formatTimeoutMessage(" helper stderr\n"), `${TIMEOUT_MESSAGE}\nhelper stderr`);
    assert.equal(titleFor(new IkunaMcpError(TIMEOUT_MESSAGE, TIMEOUT_CODE)), TIMEOUT_TITLE);
  });
});

describe("control success title", () => {
  it("falls back to Done. when Ikuna sends no message", () => {
    assert.equal(controlSuccessTitle(), "Done.");
    assert.equal(controlSuccessTitle(""), "Done.");
    assert.equal(controlSuccessTitle("Stopped."), "Stopped.");
  });

  it("shows a failure toast for status failed", () => {
    assert.deepEqual(controlResultPresentation({ status: "failed", message: "Saved layout was not written." }), {
      failure: true,
      title: "Ikuna could not complete the command",
      message: "Saved layout was not written.",
    });
    assert.equal(controlResultPresentation({ message: "Stopped." }).failure, false);
    assert.deepEqual(controlResultPresentation({}, "Switched to Deep Work."), {
      failure: false,
      title: "Switched to Deep Work.",
      message: undefined,
    });
  });
});

describe("prefix-stripped helper output", () => {
  it("strips the ikuna-mcp prefix and bridging log line", () => {
    assert.equal(prefixStripHelperOutput("[ikuna-mcp] started; bridging to com.brnsft.Ikuna.BridgeServiceXPC\n"), "");
    assert.equal(prefixStripHelperOutput("[ikuna-mcp] boom"), "boom");
    assert.equal(
      formatTimeoutMessage("[ikuna-mcp] started; bridging to x\n[ikuna-mcp] still waiting"),
      `${TIMEOUT_MESSAGE}\nstill waiting`,
    );
  });
});

describe("helper readability", () => {
  it("accepts the bundled helper and uses the Helper Missing toast when missing", async () => {
    await assertHelperReadable(resolveHelperPath(assetsPath));
    await assert.rejects(
      assertHelperReadable("/tmp/missing-ikuna-helper-276f.mjs"),
      (error: Error & { code?: string }) => {
        assert.equal(error.message, HELPER_MISSING_MESSAGE);
        assert.equal(error.code, HELPER_MISSING_CODE);
        return true;
      },
    );
    assert.equal(titleFor(new IkunaMcpError(HELPER_MISSING_MESSAGE, HELPER_MISSING_CODE)), HELPER_MISSING_TITLE);
  });
});

describe("capped stdout lines", () => {
  it("discards an oversize line and reports it without hanging", async () => {
    const readable = new PassThrough();
    const lines: string[] = [];
    let oversize = 0;
    attachCappedLineReader(
      readable,
      (line) => lines.push(line),
      () => {
        oversize += 1;
      },
    );
    readable.write(`${"x".repeat(MAX_STDOUT_LINE_BYTES + 1)}\n`);
    readable.write('{"ok":true}\n');
    readable.end();
    await new Promise((resolve) => setImmediate(resolve));
    assert.equal(oversize, 1);
    assert.deepEqual(lines, []);
  });

  it("discards an oversized chunk with no newline", async () => {
    const readable = new PassThrough();
    const lines: string[] = [];
    let oversize = 0;
    attachCappedLineReader(
      readable,
      (line) => lines.push(line),
      () => {
        oversize += 1;
      },
    );
    readable.write("x".repeat(MAX_STDOUT_LINE_BYTES + 1));
    await new Promise((resolve) => setImmediate(resolve));
    assert.equal(oversize, 1);
    assert.deepEqual(lines, []);
  });
});
