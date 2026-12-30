/* Runs a command once, in a process of its own, as Raycast would. Started by test.mjs, which makes up Sonora. */
/* eslint-disable @typescript-eslint/no-require-imports -- it replaces modules as they load, which needs require. */
const Module = require("node:module");
const path = require("node:path");

const [, , build, name, playlistId, supportPath, title] = process.argv;
const names = new Proxy({}, { get: (_, key) => key });
const raycast = {
  LaunchType: { UserInitiated: "userInitiated", Background: "background" },
  PopToRootType: names,
  Toast: { Style: names },
  LocalStorage: { getItem: async () => playlistId },
  environment: { launchType: "userInitiated", supportPath },
  // Nothing is there, so the real Sonora is never reached.
  getPreferenceValues: () => ({ sonoraApp: path.join(supportPath, "Sonora.app") }),
  updateCommandMetadata: async () => {},
  showHUD: async (message) => console.log(message),
  showToast: async ({ title }) => console.log(title),
  launchCommand: async () => {},
};

const load = Module._load;
Module._load = (id, ...rest) => (id === "@raycast/api" ? raycast : load(id, ...rest));
require(path.join(build, `${name}.js`)).default({ arguments: { name: title } });
