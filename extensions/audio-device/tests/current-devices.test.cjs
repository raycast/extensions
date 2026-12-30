const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const vm = require("node:vm");
const ts = require("typescript");

const source = fs.readFileSync(path.join(__dirname, "../src/current-devices.ts"), "utf8");
const { outputText } = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
});

function load({ input, output, volumes = {}, platform = "macOS", deviceVolumes = {} }) {
  const exports = {};
  const result = (value) => (value instanceof Error ? Promise.reject(value) : Promise.resolve(value));
  vm.runInNewContext(outputText, {
    exports,
    Promise,
    require: (name) => {
      assert.equal(name, "./audio-device");
      return {
        getDefaultInputDevice: () => result(input),
        getDefaultOutputDevice: () => result(output),
        getAllVolumeInfo: (type) => result(volumes[type] ?? {}),
        getInputDeviceVolume: (id) => result(deviceVolumes[`input:${id}`]),
        getOutputDeviceVolume: (id) => result(deviceVolumes[`output:${id}`]),
        isMacOS: platform === "macOS",
      };
    },
  });
  return async () => JSON.parse(JSON.stringify(await exports.getCurrentDevices()));
}

const mic = { id: "41", uid: "BuiltInMicrophoneDevice", name: "MacBook Pro Microphone" };
const airpods = { id: "77", uid: "aa-bb-cc-dd-ee-ff:output", name: "Jane’s AirPods Pro" };

test("pairs each default device with its own volume", async () => {
  const get = load({
    input: mic,
    output: airpods,
    volumes: {
      input: { 41: { volume: 0.75, muted: false }, 77: { volume: 0.1 } },
      output: { 41: { volume: 0.9 }, 77: { volume: 0.4, muted: true } },
    },
  });
  assert.deepEqual(await get(), {
    input: { device: mic, volume: 0.75, muted: false },
    output: { device: airpods, volume: 0.4, muted: true },
  });
});

test("on Windows, reads only the default devices' volume, input included", async () => {
  const get = load({
    platform: "Windows",
    input: mic,
    output: airpods,
    volumes: { output: new Error("lists every device") },
    deviceVolumes: { "input:41": 0.6, "output:41": 0.2, "output:77": 0.3 },
  });
  assert.deepEqual(await get(), {
    input: { device: mic, volume: 0.6 },
    output: { device: airpods, volume: 0.3 },
  });
});

test("shows the output when there is no default input, such as on a Mac mini", async () => {
  const get = load({ input: new Error("No default input device found"), output: airpods });
  assert.deepEqual(await get(), { output: { device: airpods } });
});

test("still shows devices when their volume can't be read", async () => {
  const get = load({ input: mic, output: airpods, volumes: { output: new Error("volume helper failed") } });
  assert.deepEqual(await get(), { input: { device: mic }, output: { device: airpods } });
});

test("fails when neither device can be read", async () => {
  const get = load({ input: new Error("binary missing"), output: new Error("binary missing") });
  await assert.rejects(get, /binary missing/);
});
