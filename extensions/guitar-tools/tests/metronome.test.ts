import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import {
  beatAt,
  clampBpm,
  DEFAULT_CONFIG,
  registerTap,
  sanitizeConfig,
  tempoName,
  type EngineStatus,
} from "../src/metronome-model";
import { renderMetronomeSVG, soundLabel } from "../src/metronome-display";

const engine = createRequire(__filename)("../assets/metronome-engine.cjs");

test("tempo is clamped and rounded", () => {
  assert.equal(clampBpm(12), 30);
  assert.equal(clampBpm(999), 300);
  assert.equal(clampBpm(96.4), 96);
  assert.equal(clampBpm(Number.NaN), DEFAULT_CONFIG.bpm);
});

test("invalid configuration falls back to defaults", () => {
  const config = sanitizeConfig({
    bpm: "abc",
    sound: "x",
    beats: 42,
    volume: 400,
  });
  assert.equal(config.bpm, 90);
  assert.equal(config.sound, "click");
  assert.equal(config.beats, 4);
  assert.equal(config.volume, 100);
  assert.equal(config.playing, false);
});

test("tap tempo averages intervals and resets after a pause", () => {
  let state = registerTap([], 0);
  assert.equal(state.bpm, undefined);
  state = registerTap(state.taps, 500);
  assert.equal(state.bpm, 120);
  state = registerTap(state.taps, 1000);
  state = registerTap(state.taps, 1500);
  assert.equal(state.bpm, 120);
  state = registerTap(state.taps, 5000);
  assert.deepEqual(state.taps, [5000]);
  assert.equal(state.bpm, undefined);
});

test("current beat follows the engine anchor", () => {
  const status: EngineStatus = {
    pid: 1,
    startedAt: 0,
    anchorAt: 1000,
    anchorBeat: 3,
    anchorAbs: 7,
    beats: 4,
    beatMs: 500,
    bpm: 120,
  };
  assert.deepEqual(beatAt(status, 1000), { beat: 3, abs: 7 });
  assert.deepEqual(beatAt(status, 1600), { beat: 0, abs: 8 });
  assert.deepEqual(beatAt(status, 900), { beat: 2, abs: 6 });
});

test("tempo markings", () => {
  assert.equal(tempoName(50), "Largo");
  assert.equal(tempoName(90), "Andante");
  assert.equal(tempoName(130), "Allegro");
});

test("display shows the active beat, volume and labels", () => {
  const config = { ...DEFAULT_CONFIG, bpm: 120, subdivision: 2 as const };
  const svg = renderMetronomeSVG({
    config,
    running: true,
    beat: 1,
    abs: 5,
    taps: 0,
    dark: true,
  });
  assert.match(svg, />120</);
  assert.match(svg, /Allegro/);
  assert.equal((svg.match(/class="beat active"/g) || []).length, 1);
  assert.match(svg, /PLAYING/);
  assert.equal(soundLabel(config), "Click, eighth notes");
  assert.equal(soundLabel({ ...config, sound: "rock" }), "Rock Drums");
  const muted = renderMetronomeSVG({
    config: { ...config, volume: 0 },
    running: false,
    beat: null,
    abs: 0,
    taps: 2,
    dark: false,
  });
  assert.match(muted, /Muted/);
  assert.match(muted, /TAP × 2/);
  assert.doesNotMatch(muted, /class="beat active"/);
});

test("engine keeps sample-accurate beats", () => {
  const bank = engine.buildBank();
  const cfg = engine.sanitize({
    playing: true,
    bpm: 120,
    beats: 4,
    sound: "rock",
    volume: 80,
  });
  const beats: { sample: number; beat: number }[] = [];
  const seq = engine.createSequencer(
    bank,
    () => cfg,
    (b: { sample: number; beat: number }) => beats.push(b),
  );
  let peak = 0;
  for (let i = 0; i < 100; i++) {
    const { out } = seq.render(997);
    for (let j = 0; j < out.length; j += 2) peak = Math.max(peak, Math.abs(out.readInt16LE(j)));
  }
  assert.deepEqual(
    beats.slice(0, 5).map((b) => b.sample),
    [0, 24000, 48000, 72000, 96000],
  );
  assert.deepEqual(
    beats.slice(0, 5).map((b) => b.beat),
    [0, 1, 2, 3, 0],
  );
  assert.ok(peak > 8000 && peak < 32767, `unexpected level: ${peak}`);
});

test("engine is silent at zero volume and changes tempo on the next beat", () => {
  const bank = engine.buildBank();
  let cfg = engine.sanitize({
    playing: true,
    bpm: 60,
    beats: 3,
    sound: "click",
    volume: 0,
  });
  const beats: number[] = [];
  const seq = engine.createSequencer(
    bank,
    () => cfg,
    (b: { sample: number }) => beats.push(b.sample),
  );
  const { out } = seq.render(4800);
  assert.ok(out.every((v: number) => v === 0));
  cfg = { ...cfg, bpm: 120 };
  seq.render(96000);
  assert.deepEqual(beats.slice(0, 4), [0, 48000, 72000, 96000]);
});

test("engine drum patterns", () => {
  const cfg = engine.sanitize({ sound: "rock", beats: 4 });
  const names = (beat: number, step: number) =>
    engine.hitsFor(cfg, beat, step, beat).map((h: [string, number]) => h[0]);
  assert.deepEqual(names(0, 0), ["hat", "kick"]);
  assert.deepEqual(names(1, 0), ["hat", "snare"]);
  assert.equal(engine.stepsPerBeat(engine.sanitize({ sound: "funk" })), 4);
  assert.equal(engine.stepsPerBeat(engine.sanitize({ sound: "click", subdivision: 3 })), 3);
});
