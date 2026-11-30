import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";

test("the extension exposes exactly the seven password commands", () => {
  const manifest = JSON.parse(readFileSync(join(__dirname, "../package.json"), "utf8")) as {
    version: string;
    license: string;
    platforms: string[];
    commands: { name: string; mode: string }[];
  };
  assert.equal(manifest.version, "1.0.0");
  assert.equal(manifest.license, "MIT");
  assert.deepEqual(manifest.platforms, ["macOS"]);
  assert.deepEqual(
    manifest.commands.map((command) => command.name),
    [
      "generate-password",
      "quick-random-password",
      "quick-memorable-password",
      "quick-pin",
      "check-password-strength",
      "bulk-generate-passwords",
      "manage-password-profiles",
    ],
  );
  assert.equal(
    manifest.commands.some((command) => command.name === "quick-password"),
    false,
  );
  assert.equal(manifest.commands.length, 7);
});
