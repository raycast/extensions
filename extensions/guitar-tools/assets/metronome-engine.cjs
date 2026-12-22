"use strict";
/*
 * Metronome engine: a detached Node process started by the Metronome command.
 * It synthesizes clicks and drums and streams them to SoX, which keeps the tempo
 * sample-accurate and lets the sound continue after Raycast is closed.
 *
 * Arguments: <support directory> <sox path>
 * Files: metronome-config.json (read), metronome-status.json and metronome.pid (written).
 */
const fs = require("node:fs");
const path = require("node:path");
const { execFileSync, spawn } = require("node:child_process");

const SR = 48000;
const LEAD = 0.1; // write-ahead, in seconds
const OUTPUT_LATENCY_MS = 60; // estimated device opening + SoX buffer
const SOUND_IDS = ["click", "wood", "cowbell", "rock", "pop", "funk", "shuffle"];

// ---------- Synthesis ----------

function rng(seed) {
  let s = seed >>> 0 || 1;
  return () => {
    s ^= s << 13;
    s >>>= 0;
    s ^= s >>> 17;
    s ^= s << 5;
    s >>>= 0;
    return (s / 4294967296) * 2 - 1;
  };
}

/** Biquad filter (RBJ formulas): "hp", "lp" or "bp". */
function biquad(type, freq, q) {
  const w = (2 * Math.PI * freq) / SR;
  const cos = Math.cos(w);
  const alpha = Math.sin(w) / (2 * q);
  let b0, b1, b2;
  if (type === "hp") [b0, b1, b2] = [(1 + cos) / 2, -(1 + cos), (1 + cos) / 2];
  else if (type === "lp") [b0, b1, b2] = [(1 - cos) / 2, 1 - cos, (1 - cos) / 2];
  else [b0, b1, b2] = [alpha, 0, -alpha];
  const a0 = 1 + alpha;
  const a1 = -2 * cos;
  const a2 = 1 - alpha;
  let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
  return (x) => {
    const y = (b0 * x + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2) / a0;
    x2 = x1;
    x1 = x;
    y2 = y1;
    y1 = y;
    return y;
  };
}

function make(seconds, fn) {
  const buf = new Float32Array(Math.round(seconds * SR));
  for (let i = 0; i < buf.length; i++) buf[i] = fn(i / SR);
  return buf;
}

function normalize(buf, peak) {
  let max = 0;
  for (const v of buf) max = Math.max(max, Math.abs(v));
  const fade = Math.min(buf.length, Math.round(0.005 * SR));
  for (let i = 0; i < buf.length; i++) {
    buf[i] *= max > 0 ? peak / max : 0;
    const left = buf.length - i;
    if (left < fade) buf[i] *= left / fade;
  }
  return buf;
}

const attack = (t, seconds) => Math.min(1, t / seconds);
const square = (f, t) => (Math.sin(2 * Math.PI * f * t) >= 0 ? 1 : -1);

function kick() {
  const noise = rng(7);
  const hp = biquad("hp", 1800, 0.7);
  let phase = 0;
  return normalize(
    make(0.5, (t) => {
      const f = 46 + 90 * Math.exp(-t / 0.04) + 80 * Math.exp(-t / 0.006);
      phase += (2 * Math.PI * f) / SR;
      const body = Math.sin(phase) * Math.exp(-t / 0.26);
      const beater = hp(noise()) * Math.exp(-t / 0.004) * 0.45;
      return attack(t, 0.001) * Math.tanh(1.8 * (body + beater));
    }),
    1,
  );
}

function snare() {
  const noise = rng(11);
  const hp = biquad("hp", 1600, 0.7);
  const lp = biquad("lp", 9500, 0.7);
  let p1 = 0, p2 = 0;
  return normalize(
    make(0.32, (t) => {
      const drop = 1 + 0.18 * Math.exp(-t / 0.012);
      p1 += (2 * Math.PI * 185 * drop) / SR;
      p2 += (2 * Math.PI * 330 * drop) / SR;
      const shell = Math.sin(p1) * 0.65 * Math.exp(-t / 0.05) + Math.sin(p2) * 0.35 * Math.exp(-t / 0.03);
      const n = noise();
      const wires = lp(hp(n)) * 1.15 * Math.exp(-t / 0.085);
      const crack = n * 0.35 * Math.exp(-t / 0.005);
      return attack(t, 0.0008) * Math.tanh(1.5 * (shell + wires + crack));
    }),
    0.95,
  );
}

const METAL = [205.3, 304.4, 369.6, 522.7, 540, 800].map((f) => f * 1.7);

function hat(decay, seconds, seed) {
  const noise = rng(seed);
  const bp = biquad("bp", 10000, 0.8);
  const hp = biquad("hp", 7000, 0.7);
  return normalize(
    make(seconds, (t) => {
      let metal = 0;
      for (const f of METAL) metal += square(f, t);
      const x = hp(bp((metal / METAL.length) * 0.6 + noise() * 0.7));
      return attack(t, 0.0005) * x * Math.exp(-t / decay);
    }),
    0.62,
  );
}

function click(freq, decay, peak) {
  const noise = rng(5);
  const hp = biquad("hp", 4000, 0.7);
  return normalize(
    make(decay * 7, (t) => {
      const tone = Math.sin(2 * Math.PI * freq * t) * Math.exp(-t / decay);
      const overtone = 0.25 * Math.sin(2 * Math.PI * freq * 2.01 * t) * Math.exp(-t / (decay * 0.5));
      const tick = hp(noise()) * 0.3 * Math.exp(-t / 0.0015);
      return attack(t, 0.0004) * (tone + overtone + tick);
    }),
    peak,
  );
}

function wood(freq, peak) {
  const noise = rng(31);
  const bp = biquad("bp", freq * 2.2, 3);
  return normalize(
    make(0.14, (t) => {
      const body = Math.sin(2 * Math.PI * freq * t) * Math.exp(-t / 0.03);
      const mode = 0.45 * Math.sin(2 * Math.PI * freq * 2.71 * t) * Math.exp(-t / 0.012);
      const knock = bp(noise()) * 0.9 * Math.exp(-t / 0.004);
      return attack(t, 0.0003) * (body + mode + knock);
    }),
    peak,
  );
}

function cowbell(scale, peak) {
  const bp = biquad("bp", 1150 * scale, 1.1);
  const lp = biquad("lp", 6000, 0.7);
  return normalize(
    make(0.38, (t) => {
      const tone = (square(540 * scale, t) + square(800 * scale, t)) * 0.5;
      const env = 0.72 * Math.exp(-t / 0.012) + 0.28 * Math.exp(-t / 0.11);
      return attack(t, 0.0004) * lp(bp(tone)) * env;
    }),
    peak,
  );
}

function buildBank() {
  return {
    kick: kick(),
    snare: snare(),
    hat: hat(0.022, 0.12, 23),
    openHat: hat(0.16, 0.5, 29),
    clickAccent: click(2000, 0.011, 1),
    click: click(1500, 0.011, 0.8),
    clickSub: click(1500, 0.006, 0.5),
    woodAccent: wood(1250, 1),
    wood: wood(880, 0.85),
    woodSub: wood(880, 0.5),
    cowbellAccent: cowbell(1.12, 0.95),
    cowbell: cowbell(1, 0.8),
    cowbellSub: cowbell(1, 0.45),
  };
}

// ---------- Rhythms ----------

function sanitize(raw) {
  const r = raw && typeof raw === "object" ? raw : {};
  const num = (v, min, max, fallback) =>
    Number.isFinite(Number(v)) ? Math.min(max, Math.max(min, Number(v))) : fallback;
  return {
    playing: r.playing === true,
    bpm: num(r.bpm, 20, 320, 90),
    beats: Math.round(num(r.beats, 1, 12, 4)),
    sound: SOUND_IDS.includes(r.sound) ? r.sound : "click",
    subdivision: [1, 2, 3, 4].includes(r.subdivision) ? r.subdivision : 1,
    volume: num(r.volume, 0, 100, 70),
  };
}

function stepsPerBeat(cfg) {
  switch (cfg.sound) {
    case "rock":
    case "pop":
      return 2;
    case "shuffle":
      return 3;
    case "funk":
      return 4;
    default:
      return cfg.subdivision;
  }
}

/** Hits for one step: list of [sound name, gain]. `absBeat` drives patterns without an accent. */
function hitsFor(cfg, beat, step, absBeat) {
  const hits = [];
  const add = (name, gain) => hits.push([name, gain]);
  if (cfg.sound === "click" || cfg.sound === "wood" || cfg.sound === "cowbell") {
    const s = cfg.sound;
    if (step > 0) add(`${s}Sub`, 0.55);
    else if (cfg.beats > 1 && beat === 0) add(`${s}Accent`, 1);
    else add(s, 0.85);
    return hits;
  }
  // Drums: without an accent, alternate kick and snare.
  // Simultaneous hits add up, so keep headroom to avoid clipping.
  const drum = (name, gain) => add(name, gain * 0.55);
  const beats = cfg.beats === 1 ? 2 : cfg.beats;
  const b = cfg.beats === 1 ? absBeat % 2 : beat;
  const kickOn = beats === 3 ? b === 0 : b % 2 === 0;
  const snareOn = beats === 3 ? b > 0 : b % 2 === 1;
  const snareGain = beats === 3 ? 0.6 : 0.9;
  const first = b === 0;
  switch (cfg.sound) {
    case "rock":
      drum("hat", step === 0 ? (first ? 0.95 : 0.8) : 0.5);
      if (step === 0 && kickOn) drum("kick", first ? 1 : 0.9);
      if (step === 0 && snareOn) drum("snare", snareGain);
      if (step === 1 && beats === 4 && b === 2) drum("kick", 0.75);
      break;
    case "pop":
      if (step === 0) {
        drum("kick", first ? 1 : 0.92);
        drum("hat", 0.45);
        if (snareOn) drum("snare", snareGain);
      } else drum("openHat", 0.5);
      break;
    case "funk":
      drum("hat", step === 0 ? 0.85 : step === 2 ? 0.6 : 0.32);
      if (step === 0 && kickOn) drum("kick", first ? 1 : 0.9);
      if (step === 2 && !kickOn) drum("kick", 0.7);
      if (step === 0 && snareOn) drum("snare", snareGain);
      if (step === 3 && snareOn) drum("snare", 0.22);
      if (step === 1 && kickOn && !first) drum("snare", 0.18);
      break;
    case "shuffle":
      if (step === 0) drum("hat", first ? 0.9 : 0.78);
      if (step === 2) drum("hat", 0.45);
      if (step === 0 && kickOn) drum("kick", first ? 1 : 0.9);
      if (step === 2 && snareOn && b === beats - 1) drum("kick", 0.55);
      if (step === 0 && snareOn) drum("snare", snareGain);
      break;
  }
  return hits;
}

// ---------- Continuous rendering ----------

const volumeGain = (volume) => 0.8 * Math.pow(volume / 100, 1.8);

function softClip(x) {
  const a = Math.abs(x);
  if (a < 0.8) return x;
  return Math.sign(x) * (0.8 + 0.2 * Math.tanh((a - 0.8) / 0.2));
}

/** Sequencer: renders PCM blocks and calls onBeat for each scheduled beat. */
function createSequencer(bank, getConfig, onBeat) {
  let written = 0;
  let nextBeat = 0;
  let absBeat = 0;
  let barBeat = 0;
  let lastBeats = getConfig().beats;
  let gain = 0;
  const pending = [];
  const voices = [];
  const smoothing = 1 - Math.exp(-1 / (SR * 0.01));

  function scheduleBeat() {
    const cfg = getConfig();
    if (cfg.beats !== lastBeats) {
      barBeat = 0;
      lastBeats = cfg.beats;
    }
    const len = (SR * 60) / cfg.bpm;
    const steps = stepsPerBeat(cfg);
    for (let s = 0; s < steps; s++) {
      const hits = hitsFor(cfg, barBeat, s, absBeat);
      if (hits.length) pending.push({ at: Math.round(nextBeat + (s * len) / steps), hits });
    }
    onBeat({ sample: nextBeat, beat: barBeat, absBeat, cfg });
    nextBeat += len;
    absBeat++;
    barBeat = (barBeat + 1) % cfg.beats;
  }

  function render(n) {
    while (nextBeat < written + n) scheduleBeat();
    for (let k = pending.length - 1; k >= 0; k--) {
      const e = pending[k];
      if (e.at >= written + n) continue;
      for (const [name, g] of e.hits) voices.push({ buf: bank[name], g, pos: written - e.at });
      pending.splice(k, 1);
    }
    const mix = new Float32Array(n);
    for (let v = voices.length - 1; v >= 0; v--) {
      const voice = voices[v];
      const end = Math.min(n, voice.buf.length - voice.pos);
      for (let i = Math.max(0, -voice.pos); i < end; i++) mix[i] += voice.buf[voice.pos + i] * voice.g;
      voice.pos += n;
      if (voice.pos >= voice.buf.length) voices.splice(v, 1);
    }
    const target = volumeGain(getConfig().volume);
    const out = Buffer.alloc(n * 2);
    for (let i = 0; i < n; i++) {
      gain += (target - gain) * smoothing;
      const y = softClip(mix[i] * gain);
      out.writeInt16LE(Math.round(Math.max(-1, Math.min(1, y)) * 32767), i * 2);
    }
    written += n;
    return { out, mix };
  }

  return { render, get written() { return written; } };
}

// ---------- Process ----------

function main() {
  const dir = process.argv[2];
  const soxPath = process.argv[3];
  if (!dir || !soxPath) process.exit(2);
  const CONFIG = path.join(dir, "metronome-config.json");
  const STATUS = path.join(dir, "metronome-status.json");
  const PID = path.join(dir, "metronome.pid");
  const LOG = path.join(dir, "metronome-engine.log");
  const log = (message) => {
    try {
      fs.appendFileSync(LOG, `${new Date().toISOString()} ${message}\n`);
    } catch {
      // the log is optional
    }
  };

  // Only remove files this engine owns: a new engine may already have replaced them.
  const removeIfOwn = (file, owns) => {
    try {
      if (owns(fs.readFileSync(file, "utf8"))) fs.unlinkSync(file);
    } catch {
      // already removed
    }
  };
  const releasePid = () => removeIfOwn(PID, (text) => text === String(process.pid));

  // A PID left by a crash or reboot can be reused by an unrelated process: only an engine counts.
  const isEngine = (pid) => {
    try {
      return execFileSync("/bin/ps", ["-p", String(pid), "-o", "command="], { encoding: "utf8" }).includes(__filename);
    } catch {
      return false;
    }
  };
  try {
    const other = Number(fs.readFileSync(PID, "utf8"));
    if (other && other !== process.pid && isEngine(other)) process.exit(0); // an engine is already running
  } catch {
    // no other engine
  }
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(PID, String(process.pid));

  let cfg = sanitize({});
  let mtime = 0;
  let ended = false;
  const readConfig = () => {
    try {
      const st = fs.statSync(CONFIG);
      if (st.mtimeMs === mtime) return;
      mtime = st.mtimeMs;
      cfg = sanitize(JSON.parse(fs.readFileSync(CONFIG, "utf8")));
    } catch (error) {
      if (error && error.code === "ENOENT") cfg = { ...cfg, playing: false };
    }
  };
  readConfig();
  if (!cfg.playing) cleanup(0);

  const bank = buildBank(); // before SoX, so the first sound plays as soon as it opens
  // METRONOME_OUTPUT=null tests the engine without playing sound.
  const output = process.env.METRONOME_OUTPUT === "null" ? ["-n"] : ["-d"];
  const sox = spawn(
    soxPath,
    // --ignore-length and no -q: otherwise SoX treats pending data as the whole sound's length.
    ["--ignore-length", "--buffer", "2048", "-t", "raw", "-r", String(SR), "-e", "signed-integer", "-b", "16", "-c", "1", "-L", "-", ...output],
    { stdio: ["pipe", "ignore", "pipe"] },
  );
  let stderr = "";
  sox.stderr.on("data", (d) => (stderr = (stderr + d).slice(-1000)));
  sox.stdin.on("error", () => {});
  sox.on("error", (error) => {
    log(`SoX: ${error.message}`);
    cleanup(1);
  });
  sox.on("close", (code) => {
    if (!ended) log(`SoX stopped (code ${code}) ${stderr.trim()}`);
    cleanup(ended ? 0 : 1);
  });

  let startEpoch = Date.now();
  const startedAt = startEpoch;
  let timer;
  const seq = createSequencer(bank, () => cfg, ({ sample, beat, absBeat, cfg: c }) => {
    const status = {
      pid: process.pid,
      startedAt,
      anchorAt: startEpoch + (sample / SR) * 1000 + OUTPUT_LATENCY_MS,
      anchorBeat: beat,
      anchorAbs: absBeat,
      beats: c.beats,
      beatMs: 60000 / c.bpm,
      bpm: c.bpm,
    };
    try {
      fs.writeFileSync(STATUS + ".tmp", JSON.stringify(status));
      fs.renameSync(STATUS + ".tmp", STATUS);
    } catch {
      // the display resyncs on the next beat
    }
  });

  const pump = () => {
    if (ended) return;
    readConfig();
    if (!cfg.playing) return stop();
    const due = ((Date.now() - startEpoch) / 1000 + LEAD) * SR;
    const missing = due - seq.written;
    if (missing > LEAD * SR * 1.5) {
      // The process was suspended: resync the clock instead of accumulating delay.
      startEpoch += ((missing - LEAD * SR) / SR) * 1000;
    }
    const n = Math.floor(((Date.now() - startEpoch) / 1000 + LEAD) * SR - seq.written);
    if (n > 0) sox.stdin.write(seq.render(n).out);
  };
  timer = setInterval(pump, 10);
  pump();

  function stop() {
    if (ended) return;
    ended = true;
    // Release the PID right away so a quick Start launches a new engine instead of waiting on this one.
    releasePid();
    clearInterval(timer);
    sox.kill("SIGTERM");
    setTimeout(() => cleanup(0), 400).unref();
  }

  function cleanup(code) {
    removeIfOwn(STATUS, (text) => {
      try {
        return JSON.parse(text).pid === process.pid;
      } catch {
        return true;
      }
    });
    releasePid();
    process.exit(code);
  }

  for (const signal of ["SIGTERM", "SIGINT", "SIGHUP"]) process.on(signal, stop);
}

if (require.main === module) main();
else module.exports = { SR, buildBank, createSequencer, hitsFor, sanitize, stepsPerBeat, volumeGain };
