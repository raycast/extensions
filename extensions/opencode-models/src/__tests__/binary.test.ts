import assert from "node:assert/strict";
import path from "node:path";
import { describe, it } from "node:test";
import {
  buildEnrichedEnv,
  expandHomePath,
  getCandidateBinaryPaths,
  isOpenCodeV2,
  parseSemverMajor,
  parseVersionOutput,
  resolveOpenCodeBinary,
  verifyOpenCodeBinaryVersion,
} from "../lib/binary.ts";
import { OpenCodeModelsError } from "../lib/errors.ts";

describe("binary utilities", () => {
  it("parses semver major and validates >= 2.0", () => {
    assert.equal(parseSemverMajor("2.0.0"), 2);
    assert.equal(parseSemverMajor("v2.3.2"), 2);
    assert.equal(parseSemverMajor("2.4.3-beta.1+build.9"), 2);
    assert.equal(parseSemverMajor("1.9.9"), 1);
    assert.equal(parseSemverMajor("not-a-version"), undefined);

    assert.equal(isOpenCodeV2("2.0.0"), true);
    assert.equal(isOpenCodeV2("v2.4.3"), true);
    assert.equal(isOpenCodeV2("3.0.0"), true);
    assert.equal(isOpenCodeV2("1.9.9"), false);
    assert.equal(isOpenCodeV2("0.14.0"), false);
    assert.equal(isOpenCodeV2(""), false);
  });

  it("extracts version from opencode --version output", () => {
    assert.equal(parseVersionOutput("2.4.3"), "2.4.3");
    assert.equal(parseVersionOutput("opencode v2.4.3-rc.1\n"), "2.4.3-rc.1");
    assert.equal(parseVersionOutput("unknown"), undefined);
  });

  it("expands home tilde paths cleanly", () => {
    assert.equal(expandHomePath("~", "/Users/test"), "/Users/test");
    assert.equal(
      expandHomePath("~/.opencode/bin/opencode", "/Users/test"),
      path.join("/Users/test", ".opencode/bin/opencode"),
    );
    assert.equal(expandHomePath("/opt/homebrew/bin/opencode", "/Users/test"), "/opt/homebrew/bin/opencode");
  });

  it("builds deduplicated enriched PATH for GUI environments on macOS", () => {
    const env = buildEnrichedEnv(
      { PATH: "/usr/bin:/bin:/opt/homebrew/bin", HOME: "/Users/test" },
      "darwin",
      "/Users/test",
    );
    const entries = env.PATH.split(path.delimiter);
    assert.equal(entries[0], "/opt/homebrew/bin");
    assert.equal(entries.includes("/Users/test/.opencode/bin"), true);
    assert.equal(entries.includes("/usr/bin"), true);
    assert.equal(new Set(entries).size, entries.length);
  });

  it("collects macOS and Windows candidate binary paths", () => {
    const mac = getCandidateBinaryPaths("darwin", "/Users/test", { PATH: "/custom/bin" });
    assert.equal(mac.includes("/opt/homebrew/bin/opencode"), true);
    assert.equal(mac.includes("/Users/test/.opencode/bin/opencode"), true);
    assert.equal(mac.includes("/custom/bin/opencode"), true);

    const win = getCandidateBinaryPaths("win32", "C:\\Users\\test", {
      LOCALAPPDATA: "C:\\Users\\test\\AppData\\Local",
      APPDATA: "C:\\Users\\test\\AppData\\Roaming",
      PATH: "",
    });
    assert.equal(
      win.some((p) => p.endsWith("opencode.exe")),
      true,
    );
  });

  it("resolves custom path first and rejects missing custom path", () => {
    const found = resolveOpenCodeBinary("~/bin/opencode", {
      homedir: "/Users/test",
      isExecutable: (p) => p === path.join("/Users/test", "bin/opencode"),
    });
    assert.equal(found, path.join("/Users/test", "bin/opencode"));

    assert.throws(
      () =>
        resolveOpenCodeBinary("/nonexistent/opencode", {
          isExecutable: () => false,
        }),
      (err) => err instanceof OpenCodeModelsError && err.code === "not_installed",
    );
  });

  it("resolves standard binary path and enforces >= 2.0 version guard", async () => {
    const resolved = resolveOpenCodeBinary(undefined, {
      platform: "darwin",
      homedir: "/Users/test",
      env: { PATH: "/usr/bin:/bin" },
      isExecutable: (p) => p === "/opt/homebrew/bin/opencode",
    });
    assert.equal(resolved, "/opt/homebrew/bin/opencode");

    const okVersion = await verifyOpenCodeBinaryVersion(
      resolved,
      {},
      {
        runVersionCommand: async () => "2.4.3\n",
      },
    );
    assert.equal(okVersion, "2.4.3");

    await assert.rejects(
      () =>
        verifyOpenCodeBinaryVersion(
          resolved,
          {},
          {
            runVersionCommand: async () => "1.8.2\n",
          },
        ),
      (err) => err instanceof OpenCodeModelsError && err.code === "unsupported_version",
    );
  });
});
