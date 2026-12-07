import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { parseConfigText } from "../src/lib/config-file";
import type { RootSchema } from "../src/lib/schema";

export const root = path.resolve(__dirname, "..");

export function loadBundledSchema(kind: "config" | "cli"): RootSchema {
  return JSON.parse(fs.readFileSync(path.join(root, "assets", "schema", `${kind}.json`), "utf8"));
}

export function fixtureText(name: string): string {
  return fs.readFileSync(path.join(root, "test", "fixtures", name), "utf8");
}

export function fixture(name: string) {
  return parseConfigText(fixtureText(name)).data;
}

export function tempDir(): string {
  return fs.mkdtempSync(path.join(os.tmpdir(), "opencode-config-test-"));
}
