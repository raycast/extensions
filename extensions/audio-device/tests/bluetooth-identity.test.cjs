const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const vm = require("node:vm");
const ts = require("typescript");

function loadSource(file, modules = {}) {
  const source = fs.readFileSync(path.join(__dirname, "../src", file), "utf8");
  const { outputText } = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020, esModuleInterop: true },
  });
  const exports = {};
  vm.runInNewContext(outputText, {
    exports,
    require(name) {
      assert.ok(Object.hasOwn(modules, name), `Unexpected import: ${name}`);
      return modules[name];
    },
  });
  return exports;
}

const utils = loadSource("utils.tsx");
const address = "AA-BB-CC-DD-EE-FF";
const synthetic = { id: `bt:${address}`, uid: `bt:${address}`, name: "Headphones" };
const wired = { id: "1", uid: "VirtualAudio", name: synthetic.name };

test("an exact UID wins over a Bluetooth alias, and ordinary UIDs stay distinct", () => {
  const registered = { ...synthetic, id: "2", uid: "aa:bb:cc:dd:ee:ff:output" };
  assert.equal(utils.findDeviceByUid([synthetic, registered], registered.uid), registered);
  assert.equal(utils.findDeviceByUid([wired, registered], utils.deviceUidKey(synthetic.uid)), registered);
  assert.equal(utils.findDeviceByUid([wired], synthetic.uid), undefined);
  assert.equal(utils.findDeviceByUid([wired], "OtherVirtualAudio"), undefined);
});

function preferences(items) {
  const LocalStorage = {
    allItems: async () => ({ ...items }),
    getItem: async (key) => items[key],
    setItem: async (key, value) => (items[key] = value),
    removeItem: async (key) => delete items[key],
  };
  return loadSource("device-preferences.ts", { "@raycast/api": { LocalStorage }, "./utils": utils });
}

for (const type of ["input", "output"]) {
  const registered = { id: "2", uid: `aa:bb:cc:dd:ee:ff:${type}`, name: synthetic.name };
  const otherType = type === "input" ? "output" : "input";

  test(`${type}: enforcement finds the saved radio before and after registration`, async () => {
    for (const [saved, available] of [
      [registered, synthetic],
      [synthetic, registered],
    ]) {
      const prefs = preferences({ _migrated_v3: "true", [`pinnedVolume_${type}_${saved.uid}`]: "35" });
      await prefs.setDefaultDevicePreference(type, saved.uid, saved.name);
      let devices = [wired, available];
      const switches = [];
      const volumes = [];
      const switchDevice = async (id) => {
        switches.push(id);
        devices = [wired, registered];
      };
      const setVolume = async (...args) => volumes.push(args);
      const { runAutoSwitch } = loadSource("auto-switcher.ts", {
        "@raycast/api": {
          LaunchType: { UserInitiated: "user" },
          environment: {},
          updateCommandMetadata: async () => {},
        },
        "./audio-device": {
          getInputDevices: async () => devices,
          getOutputDevices: async () => devices,
          getDefaultInputDevice: async () => wired,
          getDefaultOutputDevice: async () => wired,
          setDefaultInputDevice: switchDevice,
          getAllVolumeInfo: async () => ({ [registered.id]: { volume: 0.1 } }),
          setInputDeviceVolume: setVolume,
          setOutputDeviceVolume: setVolume,
        },
        "./device-actions": { setOutputAndSystemDevice: switchDevice },
        "./device-preferences": prefs,
        "./utils": utils,
      });
      await runAutoSwitch(type);
      assert.deepEqual(switches, [available.id]);
      assert.deepEqual(volumes, [[registered.id, 0.35]]);
    }
  });

  test(`${type}: a legacy pin can be read, updated and cleared from either UID`, async () => {
    const prefs = preferences({
      [`pinnedVolume_${type}_${registered.uid}`]: "0",
      [`pinnedVolume_${otherType}_${synthetic.uid}`]: "75",
    });
    assert.equal(await prefs.getPinnedVolume(type, synthetic.uid), 0);
    await prefs.setPinnedVolume(type, synthetic.uid, 42);
    assert.equal(await prefs.getPinnedVolume(type, registered.uid), 42);
    assert.equal((await prefs.getAllPinnedVolumes(type)).size, 1);
    await prefs.clearPinnedVolume(type, registered.uid);
    assert.equal(await prefs.getPinnedVolume(type, synthetic.uid), undefined);
    assert.equal(await prefs.getPinnedVolume(otherType, synthetic.uid), 75);
  });
}

test("a same-name HAL device only suppresses the Bluetooth row when its address matches", async () => {
  const devices = [wired, { ...wired, id: "2", uid: "11:22:33:44:55:66:output" }];
  const { macosAudioAPI } = loadSource("platform/macos.ts", {
    path,
    fs: { existsSync: () => true, statSync: () => ({ size: 1 }) },
    execa: { execa: async () => ({ stdout: JSON.stringify(devices), stderr: "" }) },
    "@raycast/api": { environment: { assetsPath: "/assets", supportPath: "/support" } },
    "./index": { TransportType: { Bluetooth: "bluetooth" } },
    "../utils": utils,
    "swift:../../swift": {
      listBluetoothAudioDevices: async () => [{ name: synthetic.name, address, connected: true, hasMic: true }],
    },
  });
  assert.ok((await macosAudioAPI.getAllDevices()).some((device) => device.id === synthetic.id));
  devices.push({ id: "3", uid: "aa:bb:cc:dd:ee:ff:output", name: "Renamed headphones" });
  assert.equal((await macosAudioAPI.getAllDevices()).length, devices.length);
});
