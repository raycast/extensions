import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, expect, test } from "vitest";
import { ConfigError } from "../src/lib/backend";
import { resolveOutputFolder } from "../src/lib/output";

let folder: string;
beforeAll(async () => {
  folder = await mkdtemp(join(tmpdir(), "stirling-output-"));
});
afterAll(async () => {
  await rm(folder, { recursive: true, force: true });
});

test("results go next to the original unless a folder is chosen", () => {
  expect(resolveOutputFolder({})).toBeUndefined();
  expect(resolveOutputFolder({ outputLocation: "nextToOriginal", outputFolder: folder })).toBeUndefined();
  expect(resolveOutputFolder({ outputLocation: "folder", outputFolder: folder })).toBe(folder);
});

test.each([
  ["no folder", undefined],
  ["a folder that does not exist", "/nonexistent/stirling-results"],
])("a chosen folder mode with %s asks for the preferences", (_label, outputFolder) => {
  expect(() => resolveOutputFolder({ outputLocation: "folder", outputFolder })).toThrow(ConfigError);
});
