const assert = require("node:assert/strict");
const { existsSync, readFileSync } = require("node:fs");
const path = require("node:path");
const { PassThrough, Readable } = require("node:stream");
const test = require("node:test");
const { promisify } = require("node:util");
const vm = require("node:vm");
const ts = require("typescript");

const source = readFileSync(path.join(__dirname, "../src/play-tts.ts"), "utf8");
const { outputText } = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2023 },
});

function loadPlayer(platform, run, respond = () => Readable.from(["audio"])) {
  const exports = {};
  const https = {
    get(url, options, callback) {
      const response = respond(new URL(url).searchParams.get("q"));
      response.statusCode ??= 200;
      process.nextTick(callback, response);
      return response;
    },
  };
  vm.runInNewContext(outputText, {
    exports,
    AbortController,
    process: { platform, env: {}, pid: process.pid },
    require(name) {
      if (name === "child_process") return { execFile: Object.assign(() => {}, { [promisify.custom]: run }) };
      if (name === "https") return https;
      return require(name);
    },
  });
  return exports.playTTS;
}

test("Windows stops the previous player before reusing its file", async () => {
  const started = Promise.withResolvers();
  const player = Promise.withResolvers();
  const files = [];
  let killed = false;
  const playTTS = loadPlayer("win32", (command, args, options) => {
    assert.equal(command, "powershell.exe");
    assert.equal(options.windowsHide, true);
    const file = options.env.RAYCAST_TTS_AUDIO_PATH;
    assert.equal(readFileSync(file, "utf8"), "audio");
    files.push(file);
    if (files.length === 1) {
      started.resolve();
      return Object.assign(player.promise, { child: { kill: () => (killed = true) } });
    }
  });
  const first = playTTS("First", "en");
  await started.promise;
  const second = playTTS("Second", "en");
  assert.ok(killed);
  player.reject(new Error("SIGTERM"));
  await Promise.all([first, second]);
  assert.deepEqual(files, [files[0], files[0]]);
  assert.equal(existsSync(files[0]), false);
});

test("a new request cancels an unfinished download and skips superseded requests", async () => {
  const started = Promise.withResolvers();
  const firstStream = new PassThrough();
  const downloads = [];
  const played = [];
  const playTTS = loadPlayer(
    "darwin",
    (_, [file]) => played.push(readFileSync(file, "utf8")),
    (text) => {
      downloads.push(text);
      if (text === "First") {
        firstStream.once("resume", started.resolve);
        firstStream.write("partial");
        return firstStream;
      }
      assert.ok(firstStream.closed);
      return Readable.from([text]);
    },
  );
  const first = playTTS("First", "en");
  await started.promise;
  await Promise.all([first, playTTS("Second", "en"), playTTS("Third", "en")]);
  assert.deepEqual(downloads, ["First", "Third"]);
  assert.deepEqual(played, ["Third"]);
});

test("macOS cleans up after afplay fails", async () => {
  let file;
  const playTTS = loadPlayer("darwin", (command, args) => {
    assert.equal(command, "afplay");
    file = args[0];
    assert.equal(readFileSync(file, "utf8"), "audio");
    throw new Error("ENOENT");
  });
  await assert.rejects(playTTS("Hello", "en"), /ENOENT/);
  assert.equal(existsSync(file), false);
});

test("HTTP errors skip playback", async () => {
  const playTTS = loadPlayer("win32", assert.fail, () => Object.assign(Readable.from([]), { statusCode: 429 }));
  await assert.rejects(playTTS("Hello", "en"), /HTTP 429/);
});
