import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import {
  findForecast,
  type Forecast,
  parseForecast,
  readableVideos,
  reportedServices,
  runForecast,
} from "../src/lib/forecast.ts";
import { commonServices, targetTitle } from "../src/lib/targets.ts";

const helper = join(import.meta.dirname, "../../.build/release/tinyclip");
const clips = process.env.TINYCLIP_CLIPS ?? "/tmp/tinyclip-clips";
const clip = join(clips, "hdr portrait.mov");
const unsupported = join(clips, "tiny.mkv");
const skip = [helper, clip, unsupported].every(existsSync)
  ? false
  : "build the helper and make the clips first, see the README";

const destination = {
  id: "email",
  name: "Email",
  megabytes: 18,
  alreadyFits: false,
  resolution: "720p",
  verdict: "soft" as const,
  goodFor: 60,
};
const report: Forecast = {
  videos: [{ path: "/a.mov", name: "a.mov", bytes: 1, duration: 1 }],
  problems: [{ path: "/b.mkv", message: "Not supported." }],
  destinations: [destination],
};

test("a complete report is accepted", () => {
  assert.deepEqual(parseForecast(JSON.stringify(report)), report);
});

test("anything else is refused", () => {
  for (const bad of [
    null,
    [],
    {},
    { ...report, videos: [{ path: "/a.mov" }] },
    { ...report, problems: ["broken"] },
    { ...report, destinations: [{ ...destination, verdict: "great" }] },
    { ...report, destinations: [{ ...destination, resolution: 720 }] },
  ]) {
    assert.throws(() => parseForecast(JSON.stringify(bad)), /doesn't understand/);
  }
  assert.throws(() => parseForecast("Unknown option"), /doesn't understand/);
});

test("a custom size only matches its own forecast", () => {
  const custom = { ...destination, id: "custom", megabytes: 7.123456, verdict: "good" as const };
  const forecast = { videos: [], problems: [], destinations: [custom] };
  assert.equal(findForecast(forecast, 7.1234564), custom);
  assert.equal(findForecast(forecast, 71), undefined);
  assert.equal(findForecast(forecast, commonServices.email), undefined);
  assert.equal(findForecast(undefined, 7), undefined);
});

test("the services are the ones in the report, without the custom size", () => {
  const signal = { ...destination, id: "signal", name: "Signal" };
  const custom = { ...destination, id: "custom", name: "7.5 MB" };
  assert.deepEqual(reportedServices({ ...report, destinations: [signal, destination, custom] }), [
    { id: "signal", name: "Signal" },
    { id: "email", name: "Email" },
  ]);
});

test("a helper that fails says why, without the command line", { skip }, async () => {
  await assert.rejects(runForecast(helper, ["--bogus"]), {
    message: "You can still compress. TinyClip's helper said: Unknown option --bogus",
  });
  await assert.rejects(runForecast("/usr/bin/false", ["/a.mov"]), {
    message: "You can still compress. TinyClip's helper stopped unexpectedly.",
  });
});

test("a missing helper asks for an update", async () => {
  await assert.rejects(runForecast("/nowhere/tinyclip", ["/a.mov"]), /too old/);
});

test("the real helper's report is understood", { skip }, async () => {
  const forecast = await runForecast(helper, [clip, unsupported], 7.5);
  assert.deepEqual(
    forecast.videos.map(({ path }) => path),
    [clip],
  );
  assert.deepEqual(
    forecast.problems.map(({ path }) => path),
    [unsupported],
  );
  for (const target of [...Object.values(commonServices), 7.5]) {
    assert.ok(findForecast(forecast, target), `no forecast for ${targetTitle(target)}`);
  }
});

test("the real helper explains files it can't read, whatever their names", { skip }, async (t) => {
  const folder = await mkdtemp(join(tmpdir(), "tinyclip-"));
  t.after(() => rm(folder, { recursive: true }));
  const names = ["Tom & Jerry #1.mov", "Zo\u00eb.mov", "cafe\u0301 100%.mov"];
  const paths = names.map((name) => join(folder, name));
  await Promise.all(paths.map((path) => writeFile(path, "not a video")));

  const forecast = await runForecast(helper, paths);
  assert.deepEqual(forecast.destinations, []);
  assert.equal(forecast.problems.length, paths.length);
  assert.deepEqual(readableVideos([clip, ...paths], forecast), [clip]);
});
