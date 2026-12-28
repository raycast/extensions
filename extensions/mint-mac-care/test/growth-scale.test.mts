// Show Disk Growth's read at today's size and at ten times it (CLAUDE.md, "Before a change merges", 2): each run in a
// process of its own (growth-scale-probe.mts), so its peak memory is the read's alone.
//
// Today's file on Yukun's Mac (2026-11-23): 131 readings over 34 days, 14,286 folders on the newest, 81 MB. The file
// grows by readings (Mint appends one a Scan and trims at about 64 MB), so ten times the readings must cost what today's
// does: only the last 30 days are read. Ten times the folders on each reading costs about ten times: that is the
// folders on one Mac, not the file's age.
//
// `npm test` runs it at a tenth of today's folders (about 8 MB); `GROWTH_SCALE=full npm test` at today's size and
// ten times it (about 80 MB and 760 MB, written to a temporary folder and removed after).

import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { HOME, TODAY, writeHistory } from "./growth-fixture.mts";

const full = process.env.GROWTH_SCALE === "full";
const base = full ? TODAY : { ...TODAY, units: Math.round(TODAY.units / 10) };
const newestAt = Date.parse("2026-11-23T09:17:00Z");

type Probe = { ms: number; maxRSSMB: number; readings: number; folders: number; days: number; bytesRead: number };
function probe(file: string): Probe {
  const out = execFileSync(
    process.execPath,
    [
      "--experimental-strip-types",
      "--import",
      new URL("./register.mjs", import.meta.url).pathname,
      "--disable-warning=MODULE_TYPELESS_PACKAGE_JSON",
      new URL("./growth-scale-probe.mts", import.meta.url).pathname,
      file,
      HOME,
    ],
    { encoding: "utf8" },
  );
  return JSON.parse(out.trim().split("\n").at(-1)!) as Probe;
}

test(
  `the read at ${full ? "today's size" : "a tenth of today's folders"} and at ten times it`,
  { timeout: 600_000 },
  () => {
    const dir = mkdtempSync(join(tmpdir(), "mint-growth-scale-"));
    try {
      const one = join(dir, "x1.jsonl");
      const readings = join(dir, "x10-readings.jsonl");
      const folders = join(dir, "x10-folders.jsonl");
      const sizes = {
        x1: writeHistory(one, { ...base, newestAt }),
        readings: writeHistory(readings, { ...base, readings: base.readings * 10, days: base.days * 10, newestAt }),
        folders: writeHistory(folders, { ...base, units: base.units * 10, newestAt }),
      };
      const at1 = probe(one);
      const atReadings = probe(readings);
      const atFolders = probe(folders);
      const mb = (bytes: number) => Math.round(bytes / 1e6);
      console.log(
        `growth read: 1x ${mb(sizes.x1)} MB → ${at1.ms} ms, ${at1.maxRSSMB} MB peak; ` +
          `10x readings ${mb(sizes.readings)} MB → ${atReadings.ms} ms, ${atReadings.maxRSSMB} MB; ` +
          `10x folders ${mb(sizes.folders)} MB → ${atFolders.ms} ms, ${atFolders.maxRSSMB} MB`,
      );
      // Ten times the readings: only the last 30 days are read, so the cost stays today's.
      assert.equal(atReadings.days, 30);
      assert.ok(atReadings.bytesRead <= sizes.x1 * 1.2, "reads about today's bytes, not ten times");
      assert.ok(atReadings.ms <= at1.ms * 2 + 300, `time ${atReadings.ms} ms against ${at1.ms} ms`);
      assert.ok(
        atReadings.maxRSSMB <= at1.maxRSSMB + 64,
        `memory ${atReadings.maxRSSMB} MB against ${at1.maxRSSMB} MB`,
      );
      // Ten times the folders: linear, never worse.
      assert.equal(atFolders.folders, at1.folders * 10);
      assert.ok(atFolders.ms <= at1.ms * 25 + 1_000, `time ${atFolders.ms} ms against ${at1.ms} ms`);
      if (full) {
        // Stated bounds (docs/decisions/raycast.md, 2026-11-23): today's size within 1.5 s and 300 MB, ten times the
        // folders within 15 s and 700 MB.
        assert.ok(at1.ms <= 1_500 && at1.maxRSSMB <= 300, JSON.stringify(at1));
        assert.ok(atReadings.ms <= 1_500 && atReadings.maxRSSMB <= 300, JSON.stringify(atReadings));
        assert.ok(atFolders.ms <= 15_000 && atFolders.maxRSSMB <= 700, JSON.stringify(atFolders));
      }
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  },
);
