const assert = require("node:assert/strict");
const { existsSync, readFileSync } = require("node:fs");
const path = require("node:path");
const { Readable } = require("node:stream");
const test = require("node:test");
const vm = require("node:vm");
const ts = require("typescript");

const source = readFileSync(path.join(__dirname, "../src/play-tts.ts"), "utf8");
const { outputText } = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2023 },
});

function loadPlayer(platform, execFile, statusCode = 200) {
  const exports = {};
  const https = {
    get(url, options, callback) {
      const response = Readable.from([Buffer.from("audio")]);
      response.statusCode = statusCode;
      process.nextTick(callback, response);
      return response;
    },
  };
  vm.runInNewContext(outputText, {
    exports,
    process: { platform, env: {} },
    require(name) {
      if (name === "child_process") return { execFile };
      if (name === "https") return https;
      return require(name);
    },
  });
  return exports.playTTS;
}

test("Windows passes each download to hidden PowerShell in a separate file", async () => {
  const files = new Set();
  const playTTS = loadPlayer("win32", (command, args, options, done) => {
    assert.equal(command, "powershell.exe");
    assert.equal(options.windowsHide, true);
    const file = options.env.RAYCAST_TTS_AUDIO_PATH;
    assert.equal(readFileSync(file, "utf8"), "audio");
    files.add(file);
    done(null);
  });
  await Promise.all([playTTS("First", "en"), playTTS("Second", "en")]);
  assert.equal(files.size, 2);
  for (const file of files) assert.equal(existsSync(file), false);
});

test("macOS cleans up after afplay fails", async () => {
  let file;
  const playTTS = loadPlayer("darwin", (command, args, done) => {
    assert.equal(command, "afplay");
    file = args[0];
    assert.equal(readFileSync(file, "utf8"), "audio");
    done(new Error("ENOENT"));
  });
  await assert.rejects(playTTS("Hello", "en"), /ENOENT/);
  assert.equal(existsSync(file), false);
});

test("HTTP errors skip playback", async () => {
  const playTTS = loadPlayer("win32", assert.fail, 429);
  await assert.rejects(playTTS("Hello", "en"), /HTTP 429/);
});
