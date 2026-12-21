// tests/local-transcript-tools.test.ts
import { describe, it, expect, afterEach } from "vitest";
import os from "node:os";
import path from "node:path";
import { getPreferenceValues } from "@raycast/api";
import { diagnosticsReport, optionalToolText, summary } from "../src/lib/doctor";
import { desertantModelReady, desertantVersion, localTranscriptPlatform } from "../src/lib/local-transcript";
import { localTranscriptMaxSeconds, localTranscriptOn } from "../src/lib/limits";

const DESERTANT = path.resolve("tests/fixtures/fake-desertant.mjs");
const prefs = getPreferenceValues<Record<string, unknown>>();

afterEach(() => {
  delete prefs.transcriptLocal;
  delete prefs.transcriptLocalMaxLength;
  for (const k of Object.keys(process.env)) if (k.startsWith("FAKE_")) delete process.env[k];
});

describe("the preferences", () => {
  it("are off by default and on only where the tool can run", () => {
    expect(localTranscriptOn()).toBe(false);
    prefs.transcriptLocal = true;
    expect(localTranscriptOn()).toBe(localTranscriptPlatform());
  });

  it("cap at 4 hours by default", () => {
    expect(localTranscriptMaxSeconds()).toBe(4 * 3600);
    prefs.transcriptLocalMaxLength = "none";
    expect(localTranscriptMaxSeconds()).toBeUndefined();
    prefs.transcriptLocalMaxLength = "2";
    expect(localTranscriptMaxSeconds()).toBe(7200);
  });
});

describe("Check Tools", () => {
  it("asks desertant its version and whether its model is downloaded", async () => {
    expect(await desertantVersion(DESERTANT)).toBe("1.0.9 (desert-ant-core 7.0.3)");
    expect(await desertantModelReady(DESERTANT)).toBe(true);
    process.env.FAKE_DA_MODEL = "missing";
    expect(await desertantModelReady(DESERTANT)).toBe(false);
    process.env.FAKE_DA_MODEL = "broken";
    expect(await desertantModelReady(DESERTANT)).toBeUndefined();
    const nowhere = path.join(os.tmpdir(), "no-such-desertant");
    expect(await desertantVersion(nowhere)).toBeUndefined();
    expect(await desertantModelReady(nowhere)).toBeUndefined();
  });

  it("lists it as optional, never as a problem", () => {
    const tool = { id: "desertant", purpose: "p", path: "/opt/homebrew/bin/desertant" };
    expect(optionalToolText({ ...tool, found: false })).toBe("Not installed (optional)");
    expect(optionalToolText({ ...tool, found: true, version: "1.0.9", model: "missing" })).toBe(
      "1.0.9 · speech model not downloaded yet (about 700 MB on first use)",
    );
    const report = diagnosticsReport(
      {
        system: "macOS",
        raycast: "1",
        node: "v22",
        tools: [],
        optional: [{ ...tool, found: true, version: "1.0.9", model: "downloaded" }],
        folder: { path: "/x", writable: true },
        settings: [],
      },
      Date.now(),
      "/Users/me",
    );
    expect(report).toContain("**Optional**");
    expect(report).toContain("- desertant: 1.0.9 · speech model downloaded · /opt/homebrew/bin/desertant");
    expect(summary([], Date.now())).toBe("Every tool was found and runs.");
  });
});
