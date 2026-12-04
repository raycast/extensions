import assert from "node:assert/strict";
import { test } from "node:test";

import { durationToFrames, summarize, tail } from "./log.ts";

// After Effects puts a narrow no-break space before AM/PM in its timestamps.
const NNBSP = "\u202f";

const sample = `aerender version 25.0x52
PROGRESS:  11/10/2026 12:00:01 PM: Starting composition “Main Comp”.
PROGRESS:  Render Settings: Best Settings
PROGRESS:  Start: 0:00:00:00
PROGRESS:  End: 0:00:09:29
PROGRESS:  Duration: 0:00:10:00
PROGRESS:  Frame Rate: 30.00 (comp)
PROGRESS:  Output Module: High Quality
PROGRESS:  Output To: /Users/vigs/Renders/Main Comp.mov
PROGRESS:  0:00:00:00 (1): 0 Seconds
PROGRESS:  0:00:01:05 (36): 1 Seconds
PROGRESS:  0:00:04:29 (150): 4 Seconds`;

test("reads the comp, its length, its output and how far it got", () => {
  const s = summarize(sample);
  assert.equal(s.comps.length, 1);
  assert.deepEqual(s.current, {
    name: "Main Comp",
    frame: 150,
    total: 300,
    outputs: ["/Users/vigs/Renders/Main Comp.mov"],
    finished: false,
  });
  assert.equal(s.finished, false);
});

test("a finished render", () => {
  const s = summarize(
    `${sample}
PROGRESS:  0:00:09:29 (300): 9 Seconds
PROGRESS:  11/10/2026 12:00:12 PM: Finished composition “Main Comp”.
PROGRESS:  Total Time Elapsed: 12 Seconds`,
  );
  assert.equal(s.current?.finished, true);
  assert.equal(s.current?.frame, 300);
  assert.equal(s.finished, true);
});

test("several comps in one render queue", () => {
  const s = summarize(
    `${sample}
PROGRESS:  11/10/2026 12:00:12 PM: Finished composition “Main Comp”.
PROGRESS:  11/10/2026 12:00:13 PM: Starting composition “Lower Third”.
PROGRESS:  Frame Rate: 25.00 (comp)
PROGRESS:  Duration: 0:00:02:00
PROGRESS:  0:00:00:10 (11): 0 Seconds`,
  );
  assert.deepEqual(
    s.comps.map((c) => [c.name, c.frame, c.total, c.finished]),
    [
      ["Main Comp", 300, 300, true],
      ["Lower Third", 11, 50, false],
    ],
  );
});

test("drop-frame durations", () => {
  assert.equal(durationToFrames([0, 0, 10, 0], 29.97), 300);
  const s = summarize(`PROGRESS:  Starting composition “DF”.
PROGRESS:  Duration: 0;00;01;00
PROGRESS:  Frame Rate: 29.97 (comp)`);
  assert.equal(s.current?.total, 30);
});

test("collects error lines", () => {
  const s = summarize(`aerender ERROR: No comps to render.
aerender version 25.0x52`);
  assert.deepEqual(s.errors, ["aerender ERROR: No comps to render."]);
});

test("tail keeps the last lines", () => {
  assert.equal(tail("a\nb\nc\n", 2), "b\nc");
});

// From a real AE 27 render where footage was missing: aerender exited with 0, the lines after the
// error came out of order, and its own lines came last. Paths are made up.
const failedLog = `INFO:After Effects (Beta): this project must be converted from version 26.5 (Apple Arm 64). The original file will be unchanged.
WARNING:After Effects (Beta) warning: Project XMP data could not be read: "Plugin API not available." (2)
PROGRESS: Adding specified comp to Render Queue
PROGRESS:  30/11/26 6:23:56${NNBSP}PM GMT+5:30: Starting composition “Comp 1”.

PROGRESS:  Render Settings: Best Settings
PROGRESS:  Solos: Current Settings
PROGRESS:  An unexpected error occurred while exporting a composition.

Error Code: 1

Please restart After Effects and retry the export.
PROGRESS:  30/11/26 6:23:56${NNBSP}PM GMT+5:30: Finished composition “Comp 1”.


PROGRESS:  Total Time Elapsed: 
WARNING:After Effects (Beta) warning: logged 7 errors, please check log.  First error was “error: Unable to Render: File Not Found /Footage/Screen Recording.mov”
PROGRESS:  Time Span: Work Area
PROGRESS:  Duration: 0:00:04:11
PROGRESS:  Frame Rate: 30.00 (comp)
PROGRESS:  Output To: /Renders/Comp 1.mp4
PROGRESS:  Post-Render Action: None
PROGRESS:   
PROGRESS:  
aerender version 27.1x57
PROGRESS: Launching After Effects...`;

test("a render that failed but exited with 0", () => {
  const s = summarize(failedLog);
  assert.equal(s.failed, true);
  assert.equal(s.error, "Unable to Render: File Not Found /Footage/Screen Recording.mov");
  // The duration came after "Finished", and still belongs to Comp 1. It didn't render, so no frames.
  assert.deepEqual(
    s.comps.map((c) => [c.name, c.frame, c.total, c.outputs]),
    [["Comp 1", 0, 131, ["/Renders/Comp 1.mp4"]]],
  );
});

test("tail leaves out aerender's own late lines, labels and blank lines", () => {
  assert.equal(
    tail(failedLog, 3),
    "Frame Rate: 30.00 (comp)\nOutput To: /Renders/Comp 1.mp4\nPost-Render Action: None",
  );
});

// From a real AE 27 render that worked.
test("a real successful render", () => {
  const frames = Array.from(
    { length: 31 },
    (_, i) =>
      `PROGRESS:  0:00:${String(Math.floor(i / 30)).padStart(2, "0")}:${String(i % 30).padStart(2, "0")} (${i + 1}): 0 Seconds`,
  );
  const s = summarize(`PROGRESS: Adding specified comp to Render Queue
PROGRESS:  30/11/26 6:25:26${NNBSP}PM GMT+5:30: Starting composition “Comp 1”.
PROGRESS:  Time Span: Custom
PROGRESS:  Duration: 0:00:01:01
PROGRESS:  Frame Rate: 30.00 (comp)
PROGRESS:  Output To: /Renders/Comp 1.mp4
${frames.join("\n")}
PROGRESS:  30/11/26 6:25:27${NNBSP}PM GMT+5:30: Finished composition “Comp 1”.
PROGRESS:  Total Time Elapsed: 1 Seconds
aerender version 27.0x78
PROGRESS: Launching After Effects...`);
  assert.equal(s.failed, false);
  assert.equal(s.error, null);
  assert.deepEqual([s.current?.frame, s.current?.total, s.current?.finished], [31, 31, true]);
  assert.equal(s.finished, true);
});
