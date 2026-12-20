// tests/jobs-files.test.ts
import { describe, it, expect, beforeEach } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import {
  createJobDir,
  jobKey,
  jobsRoot,
  listJobDirs,
  readJson,
  writeJsonAtomic,
  ageMs,
  touch,
  publishJsonExclusive,
  JOB_KINDS,
} from "../src/lib/jobs/files";

let root: string;
beforeEach(() => {
  root = jobsRoot(fs.mkdtempSync(path.join(os.tmpdir(), "jobs-")));
});

describe("job files", () => {
  it("publishes a file only once and keeps the first", () => {
    const dir = createJobDir(root, "run-1");
    const file = path.join(dir, "result.json");
    expect(publishJsonExclusive(file, { schema: 1, n: 1 })).toBe(true);
    expect(publishJsonExclusive(file, { schema: 1, n: 2 })).toBe(false);
    expect(readJson<{ schema: number; n: number }>(file)).toEqual({ schema: 1, n: 1 });
    // No temp file is left behind either way.
    expect(fs.readdirSync(dir)).toEqual(["result.json"]);
  });
  it("lists nothing when the jobs folder does not exist", () => {
    expect(listJobDirs(root)).toEqual([]);
  });
  it("creates a private folder and lists it", () => {
    const dir = createJobDir(root, "run-1");
    expect(listJobDirs(root)).toEqual([dir]);
    if (process.platform !== "win32") expect(fs.statSync(dir).mode & 0o777).toBe(0o700);
  });
  it("writes JSON atomically and leaves no temp file", () => {
    const dir = createJobDir(root, "run-1");
    writeJsonAtomic(path.join(dir, "state.json"), { schema: 1, n: 1 });
    expect(fs.readdirSync(dir)).toEqual(["state.json"]);
    expect(readJson(path.join(dir, "state.json"))).toEqual({ schema: 1, n: 1 });
    if (process.platform !== "win32") expect(fs.statSync(path.join(dir, "state.json")).mode & 0o777).toBe(0o600);
  });
  it("reads a missing, truncated or newer-schema file as absent", () => {
    const dir = createJobDir(root, "run-1");
    expect(readJson(path.join(dir, "none.json"))).toBeUndefined();
    fs.writeFileSync(path.join(dir, "cut.json"), '{"schema":1,"n"');
    expect(readJson(path.join(dir, "cut.json"))).toBeUndefined();
    fs.writeFileSync(path.join(dir, "new.json"), '{"schema":2}');
    expect(readJson(path.join(dir, "new.json"))).toBeUndefined();
  });
  it("derives one key per download and a different one per format", () => {
    const a = { kind: "video", url: "https://e.com/v", folder: "/out", format: "Best · MP4" };
    expect(jobKey(a)).toBe(jobKey({ ...a }));
    expect(jobKey(a)).toHaveLength(32);
    expect(jobKey({ ...a, format: "720p · MP4" })).not.toBe(jobKey(a));
  });
  it("reports a file's age, and none for a missing file", () => {
    const file = path.join(createJobDir(root, "run-1"), "watching");
    expect(ageMs(file)).toBeUndefined();
    touch(file);
    expect(ageMs(file, Date.now() + 5000)).toBeGreaterThanOrEqual(5000);
  });
  it("knows exactly the six kinds of job", () => {
    expect([...JOB_KINDS].sort()).toEqual(["file", "gallery", "thumbnail", "transcript", "video", "website"]);
  });
});
