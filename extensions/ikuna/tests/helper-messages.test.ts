import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import { resolveHelperPath } from "../src/helper.ts";

const assetsPath = join(fileURLToPath(new URL(".", import.meta.url)), "..", "assets");

describe("bundled helper messages", () => {
  it("keeps ikuna-mcp.mjs client-neutral and uses ikuna.app", () => {
    const helperPath = resolveHelperPath(assetsPath);
    const source = readFileSync(helperPath, "utf8");
    assert.match(source, /export function normalizeToolListMessage/);
    assert.match(source, /const INSTALL_URL = "https:\/\/ikuna\.app";/);
    assert.match(source, /throw new CliError\("Ikuna isn't running\. Open Ikuna, then try again\."\);/);
    assert.doesNotMatch(source, /npx -y ikuna-mcp/);
    assert.doesNotMatch(source, /brnsft\.com\/ikuna/);
    assert.doesNotMatch(source, /Node\.js Not Found/);
    assert.doesNotMatch(source, /Could not find npx/);
    assert.match(source, /1048576/);
  });

  it("stubs bundled setup.mjs so it cannot write into other MCP clients", () => {
    const setupPath = join(assetsPath, "ikuna-mcp", "bin", "setup.mjs");
    const source = readFileSync(setupPath, "utf8");
    assert.equal(
      source,
      "export function knownClientIDs() {\n  return [];\n}\n\nexport async function runSetup() {\n  return 2;\n}\n",
    );
    assert.doesNotMatch(source, /disabledRunSetup/);
    assert.doesNotMatch(source, /npx/);
  });
});
