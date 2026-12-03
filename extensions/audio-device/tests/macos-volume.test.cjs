const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const vm = require("node:vm");
const ts = require("typescript");

const { outputText } = ts.transpileModule(fs.readFileSync(path.join(__dirname, "../src/platform/macos.ts"), "utf8"), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020, esModuleInterop: true },
});

function loadMacos(swift) {
  const modules = {
    path,
    fs: {},
    execa: {},
    "@raycast/api": { environment: { assetsPath: "/assets", supportPath: "/support" } },
    "./index": { TransportType: { Bluetooth: "bluetooth" } },
    "../utils": {},
    "swift:../../swift": swift,
  };
  const exports = {};
  vm.runInNewContext(outputText, { exports, require: (name) => modules[name] });
  return exports.macosAudioAPI;
}

const webcam = { id: 1, name: "Webcam", volume: null, muted: false, isDefault: false };
const mic = { id: 2, name: "Microphone", volume: 33, muted: true, isDefault: true };

test("a device without a readable volume does not hide the other input volumes", async () => {
  const api = loadMacos({ listDeviceVolumes: async () => [webcam, mic] });
  const volumes = await api.getAllInputVolumeInfo();
  assert.equal(volumes["1"].volume, undefined);
  assert.equal(volumes["2"].volume, 0.33);
  assert.equal(await api.getInputDeviceVolume("1"), undefined);
  assert.equal(await api.getInputDeviceVolume("2"), 0.33);
});

test("volume and mute changes reach the selected device and direction", async () => {
  const calls = [];
  const api = loadMacos({
    listDeviceVolumes: async () => [webcam, mic],
    setDeviceVolume: async (...args) => calls.push(["volume", ...args]),
    setDeviceMute: async (...args) => calls.push(["mute", ...args]),
  });
  await api.setOutputDeviceVolume("2", 0.5);
  assert.equal(await api.toggleInputDeviceMute("2"), false);
  assert.deepEqual(calls, [
    ["volume", 2, "output", 50],
    ["mute", 2, "input", false],
  ]);
  await assert.rejects(api.toggleInputDeviceMute("3"));
});
