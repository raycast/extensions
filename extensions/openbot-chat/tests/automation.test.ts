import assert from "node:assert/strict";
import path from "path";
import { describe, it } from "node:test";
import { parseLoopbackBaseUrl, readAutomationFiles, resolveAutomationDirectory } from "../src/lib/automation";
import { automationFs } from "./helpers";

const DIR = path.join("/tmp", "openbot-automation");

describe("resolveAutomationDirectory", () => {
  const home = "/Users/ada";

  it("uses the OpenBot automation folder when the preference is empty", () => {
    const expected = path.join(home, "Library", "Application Support", "OpenBot", "automation");
    assert.equal(resolveAutomationDirectory(undefined, home), expected);
    assert.equal(resolveAutomationDirectory("  ", home), expected);
  });

  it("expands a tilde path", () => {
    assert.equal(resolveAutomationDirectory("~", home), home);
    assert.equal(
      resolveAutomationDirectory("~/Library/Application Support/OpenBot/automation", home),
      path.join(home, "Library", "Application Support", "OpenBot", "automation")
    );
  });

  it("keeps an absolute path", () => {
    assert.equal(resolveAutomationDirectory("/custom/automation", home), "/custom/automation");
  });
});

describe("parseLoopbackBaseUrl", () => {
  it("accepts http://127.0.0.1 with an explicit port", () => {
    assert.deepEqual(parseLoopbackBaseUrl("http://127.0.0.1:4317\n"), { ok: true, baseUrl: "http://127.0.0.1:4317" });
  });

  it("rejects hosts other than 127.0.0.1", () => {
    for (const raw of [
      "http://localhost:4317",
      "http://0.0.0.0:4317",
      "http://evil.example:4317",
      "https://127.0.0.1:4317",
    ]) {
      assert.equal(parseLoopbackBaseUrl(raw).ok, false);
      if (!parseLoopbackBaseUrl(raw).ok) {
        assert.equal(parseLoopbackBaseUrl(raw).issue, "unsafe-url");
      }
    }
  });
});

describe("readAutomationFiles", () => {
  it("reports that OpenBot is not installed when the folder and the app are missing", () => {
    const result = readAutomationFiles({
      automationDir: DIR,
      appInstalled: false,
      fs: automationFs({ dirExists: false }),
    });
    assert.deepEqual(result, { ok: false, issue: "not-installed" });
  });

  it("reports that local scripts are off when the folder is missing and the app is installed", () => {
    const result = readAutomationFiles({
      automationDir: DIR,
      appInstalled: true,
      fs: automationFs({ dirExists: false }),
    });
    assert.deepEqual(result, { ok: false, issue: "automation-unavailable" });
  });

  it("reports that local scripts are off when the token file is missing", () => {
    const result = readAutomationFiles({
      automationDir: DIR,
      appInstalled: true,
      fs: automationFs({ dirExists: true, files: { url: "http://127.0.0.1:4317" } }),
    });
    assert.deepEqual(result, { ok: false, issue: "automation-unavailable" });
  });

  it("reads a trimmed token only after the url is a loopback address", () => {
    const fs = automationFs({
      dirExists: true,
      files: { url: "http://127.0.0.1:4317\n", token: "  local-test-token-value\n" },
    });
    const result = readAutomationFiles({ automationDir: DIR, appInstalled: true, fs });
    assert.deepEqual(result, { ok: true, baseUrl: "http://127.0.0.1:4317", token: "local-test-token-value" });
    assert.deepEqual(fs.reads, ["url", "token"]);
  });

  it("does not read the token when the url is not 127.0.0.1", () => {
    const fs = automationFs({
      dirExists: true,
      files: { url: "http://evil.example/secret", token: "local-test-token-value" },
    });
    const result = readAutomationFiles({ automationDir: DIR, appInstalled: true, fs });
    assert.deepEqual(result, { ok: false, issue: "unsafe-url" });
    assert.deepEqual(fs.reads, ["url"]);
    assert.equal(JSON.stringify(result).includes("local-test-token-value"), false);
  });
});
