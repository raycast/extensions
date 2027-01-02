import * as fs from "node:fs";
import { afterEach, beforeEach, expect, it } from "vitest";
import { GroveLog } from "../src/core/log";
import { TempDir } from "./helpers/temp";

let temp: TempDir;
beforeEach(() => {
  temp = new TempDir();
});
afterEach(() => temp.dispose());

it("writes one timestamped line per message", () => {
  const log = new GroveLog(temp.combine("data"));
  log.write("first\nsecond", new Date(Date.UTC(2026, 10, 1, 12)));
  log.error("scan failed", new Error("boom"));
  const lines = fs.readFileSync(log.filePath, "utf8").trimEnd().split("\n");
  expect(lines[0]).toBe("2026-11-01T12:00:00.000Z first | second");
  expect(lines[1]).toMatch(/Z scan failed: Error: boom/);
  expect(lines).toHaveLength(2);
});

it("rolls over to grove.log.old past 512 KB", () => {
  const log = new GroveLog(temp.path);
  fs.writeFileSync(log.filePath, "x".repeat(600 * 1024));
  log.write("fresh");
  expect(fs.statSync(`${log.filePath}.old`).size).toBe(600 * 1024);
  expect(fs.readFileSync(log.filePath, "utf8")).toMatch(/Z fresh\n$/);
});
