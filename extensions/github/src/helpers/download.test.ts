import assert from "node:assert/strict";
import { resolve } from "node:path";
import { test } from "node:test";
import { pathToFileURL } from "node:url";

test("separates branch names from file and folder paths at component boundaries", async () => {
  const { parseGitHubUrl } = await import(pathToFileURL(resolve("src/helpers/download.ts")).href);
  const branches = ["feature/sea", "feature/search"];
  const base = "https://github.com/acme/app";
  const file = parseGitHubUrl(`${base}/blob/feature/search/src/a%20b.ts`, branches);
  assert.equal(file.ref, "feature/search");
  assert.equal(file.path, "src/a b.ts");
  assert.equal(parseGitHubUrl(`${base}/tree/feature/search`, branches).path, undefined);
  assert.equal(parseGitHubUrl(`${base}/tree/feature/search/src`, branches).path, "src");
  assert.equal(parseGitHubUrl(`${base}/blob/main/src/a.ts`).ref, "main");
  assert.equal(parseGitHubUrl(`${base}/tree/v1.0/docs`, []).ref, "v1.0");
});
