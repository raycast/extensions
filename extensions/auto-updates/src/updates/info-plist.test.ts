import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, expect, test } from "vitest";
import { readInfoPlist } from "./info-plist";

let app: string;

beforeEach(() => {
  app = mkdtempSync(join(tmpdir(), "info-plist-test-"));
  mkdirSync(join(app, "Contents"));
});

afterEach(() => rmSync(app, { recursive: true, force: true }));

test("reads top-level strings from a binary Info.plist", async () => {
  const path = join(app, "Contents", "Info.plist");
  writeFileSync(
    path,
    `<?xml version="1.0" encoding="UTF-8"?><plist version="1.0"><dict>
      <key>LSRequiresNativeExecution</key><true/>
      <key>Nested</key><dict><key>CFBundleVersion</key><string>wrong</string></dict>
      <key>CFBundleVersion</key><string>1.10</string>
      <key>SUFeedURL</key><string>https://example.com/?a=1&amp;b=2</string>
    </dict></plist>`,
  );
  execFileSync("/usr/bin/plutil", ["-convert", "binary1", path]);

  expect(await readInfoPlist(app)).toEqual(
    new Map([
      ["CFBundleVersion", "1.10"],
      ["SUFeedURL", "https://example.com/?a=1&b=2"],
    ]),
  );
});
