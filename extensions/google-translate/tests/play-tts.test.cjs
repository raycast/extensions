const assert = require("node:assert/strict");
const { EventEmitter } = require("node:events");
const { readFileSync } = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const vm = require("node:vm");
const ts = require("typescript");

function createFakeProcess() {
  const proc = new EventEmitter();
  proc.stderr = new EventEmitter();
  proc.killed = false;
  proc.kill = () => {
    proc.killed = true;
    proc.emit("close", null, "SIGTERM");
  };
  return proc;
}

function createHarness({
  platform = "win32",
  tmpdir = "C:\\Temp\\tts test",
  statusCode = 200,
  chunks = [Buffer.from([0xff, 0xf3, 0x84, 0xc4])],
  requestError = null,
  responseError = null,
  deferDownload = false,
  onSpawn = null,
} = {}) {
  const source = readFileSync(path.join(__dirname, "../src/simple-translate.ts"), "utf8");
  const code = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, esModuleInterop: true },
  }).outputText;

  const files = new Map();
  const spawns = [];
  const requests = [];
  let uuidCounter = 0;
  let releaseDownloads = [];

  const exports = {};
  vm.runInNewContext(code, {
    exports,
    Buffer,
    console: { log() {}, error() {} },
    process: { platform, env: { EXISTING: "1" } },
    require(name) {
      if (name === "../vendor/@iamtraction-translate/src") {
        return { translate: async () => ({}) };
      }
      if (name === "google-tts-api") {
        return {
          getAudioUrl: (text, opts) => `https://translate.google.com/translate_tts?q=${encodeURIComponent(text)}&tl=${opts.lang}`,
        };
      }
      if (name === "crypto") {
        return { randomUUID: () => `uuid-${++uuidCounter}` };
      }
      if (name === "os") {
        return { tmpdir: () => tmpdir };
      }
      if (name === "path") {
        return platform === "win32" ? path.win32 : path.posix;
      }
      if (name === "fs") {
        return {
          existsSync: (filePath) => files.has(filePath),
          writeFileSync: (filePath, data) => files.set(filePath, Buffer.from(data)),
          unlinkSync: (filePath) => {
            if (!files.delete(filePath)) {
              throw new Error(`ENOENT: ${filePath}`);
            }
          },
        };
      }
      if (name === "https") {
        return {
          get: (url, options, callback) => {
            const req = new EventEmitter();
            requests.push({ url, options });
            const deliver = () => {
              if (requestError) {
                req.emit("error", requestError);
                return;
              }
              const res = new EventEmitter();
              res.statusCode = statusCode;
              res.resumed = false;
              res.resume = () => {
                res.resumed = true;
              };
              callback(res);
              if (responseError) {
                res.emit("error", responseError);
                return;
              }
              if (statusCode >= 200 && statusCode < 300) {
                for (const chunk of chunks) {
                  res.emit("data", chunk);
                }
                res.emit("end");
              }
            };
            if (deferDownload) {
              releaseDownloads.push(deliver);
            } else {
              setImmediate(deliver);
            }
            return req;
          },
        };
      }
      if (name === "child_process") {
        return {
          spawn: (command, args, options) => {
            const proc = createFakeProcess();
            spawns.push({ command, args, options, proc });
            if (onSpawn) {
              onSpawn({ command, args, options, proc });
            } else {
              setImmediate(() => proc.emit("close", 0, null));
            }
            return proc;
          },
        };
      }
      if (name === "./languages" || name === "./types") {
        return {};
      }
      throw new Error(`Unexpected import: ${name}`);
    },
  });

  return {
    playTTS: exports.playTTS,
    files,
    spawns,
    requests,
    releaseNextDownload: () => {
      const next = releaseDownloads.shift();
      if (next) next();
    },
  };
}

test("plays downloaded MP3 via hidden PowerShell MCI on Windows and cleans up temp file", async () => {
  let fileExistedDuringPlayback = false;
  const harness = createHarness({
    platform: "win32",
    tmpdir: "C:\\Users\\Łukasz O'Connor\\Temp",
    onSpawn: ({ options, proc }) => {
      fileExistedDuringPlayback = harness.files.has(options.env.RAYCAST_TTS_AUDIO_PATH);
      setImmediate(() => proc.emit("close", 0, null));
    },
  });

  await harness.playTTS("Hello world", "en");

  assert.equal(harness.spawns.length, 1);
  const call = harness.spawns[0];
  assert.equal(call.command, "powershell.exe");
  assert.deepEqual(Array.from(call.args).slice(0, 6), [
    "-NoProfile",
    "-NonInteractive",
    "-WindowStyle",
    "Hidden",
    "-EncodedCommand",
    call.args[5],
  ]);
  assert.equal(call.options.windowsHide, true);
  assert.equal(call.options.env.EXISTING, "1");
  assert.equal(
    call.options.env.RAYCAST_TTS_AUDIO_PATH,
    "C:\\Users\\Łukasz O'Connor\\Temp\\raycast-google-translate-uuid-1.mp3",
  );
  const decodedScript = Buffer.from(call.args[5], "base64").toString("utf16le");
  assert.match(decodedScript, /CharSet = CharSet\.Unicode/);
  assert.match(decodedScript, /\$env:RAYCAST_TTS_AUDIO_PATH/);
  assert.equal(fileExistedDuringPlayback, true);
  assert.equal(harness.files.size, 0);
});

test("keeps afplay playback on macOS and cleans up temp file", async () => {
  const harness = createHarness({
    platform: "darwin",
    tmpdir: "/tmp",
  });

  await harness.playTTS("Bonjour", "fr");

  assert.equal(harness.spawns.length, 1);
  assert.equal(harness.spawns[0].command, "afplay");
  assert.deepEqual(Array.from(harness.spawns[0].args), ["/tmp/raycast-google-translate-uuid-1.mp3"]);
  assert.equal(harness.files.size, 0);
});

test("rejects and removes temp file when player fails to spawn", async () => {
  const harness = createHarness({
    platform: "win32",
    onSpawn: ({ proc }) => {
      setImmediate(() => {
        const err = new Error("spawn powershell.exe ENOENT");
        err.code = "ENOENT";
        proc.emit("error", err);
      });
    },
  });

  await assert.rejects(() => harness.playTTS("Hello", "en"), /ENOENT/);
  assert.equal(harness.files.size, 0);
});

test("rejects with stderr detail and removes temp file when player exits non-zero", async () => {
  const harness = createHarness({
    platform: "win32",
    onSpawn: ({ proc }) => {
      setImmediate(() => {
        proc.stderr.emit("data", Buffer.from("MCI open failed with code 277\r\n"));
        proc.emit("close", 1, null);
      });
    },
  });

  await assert.rejects(() => harness.playTTS("Hello", "en"), /MCI open failed with code 277/);
  assert.equal(harness.files.size, 0);
});

test("rejects on non-2xx HTTP status without writing or spawning", async () => {
  const harness = createHarness({
    platform: "win32",
    statusCode: 429,
  });

  await assert.rejects(() => harness.playTTS("Hello", "en"), /HTTP 429/);
  assert.equal(harness.spawns.length, 0);
  assert.equal(harness.files.size, 0);
});

test("handles response stream errors while draining a non-2xx response", async () => {
  const harness = createHarness({
    platform: "win32",
    statusCode: 502,
    responseError: new Error("aborted"),
  });

  await assert.rejects(() => harness.playTTS("Hello", "en"), /HTTP 502/);
  assert.equal(harness.spawns.length, 0);
  assert.equal(harness.files.size, 0);
});

test("rejects on network error without spawning", async () => {
  const harness = createHarness({
    platform: "win32",
    requestError: new Error("socket hang up"),
  });

  await assert.rejects(() => harness.playTTS("Hello", "en"), /socket hang up/);
  assert.equal(harness.spawns.length, 0);
  assert.equal(harness.files.size, 0);
});

test("stops active playback when triggered again and uses distinct temp files", async () => {
  const procs = [];
  const harness = createHarness({
    platform: "win32",
    onSpawn: ({ proc }) => {
      procs.push(proc);
    },
  });

  const first = harness.playTTS("First", "en");
  await new Promise((resolve) => setImmediate(resolve));
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(procs.length, 1);

  const second = harness.playTTS("Second", "en");
  await new Promise((resolve) => setImmediate(resolve));
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(procs[0].killed, true);
  assert.equal(procs.length, 2);
  assert.notEqual(
    harness.spawns[0].options.env.RAYCAST_TTS_AUDIO_PATH,
    harness.spawns[1].options.env.RAYCAST_TTS_AUDIO_PATH,
  );

  procs[1].emit("close", 0, null);
  await Promise.all([first, second]);
  assert.equal(harness.files.size, 0);
});

test("skips playback when superseded during download", async () => {
  const harness = createHarness({
    platform: "win32",
    deferDownload: true,
  });

  const first = harness.playTTS("First", "en");
  const second = harness.playTTS("Second", "en");

  harness.releaseNextDownload();
  harness.releaseNextDownload();

  await Promise.all([first, second]);
  assert.equal(harness.spawns.length, 1);
  assert.equal(harness.files.size, 0);
});

test("ignores empty or whitespace-only text", async () => {
  const harness = createHarness({ platform: "win32" });
  await harness.playTTS("   ", "en");
  assert.equal(harness.requests.length, 0);
  assert.equal(harness.spawns.length, 0);
});

test("rejects on unsupported platform and removes temp file", async () => {
  const harness = createHarness({ platform: "linux", tmpdir: "/tmp" });
  await assert.rejects(() => harness.playTTS("Hello", "en"), /not supported on linux/);
  assert.equal(harness.files.size, 0);
});
