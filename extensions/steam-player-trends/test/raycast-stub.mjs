// @raycast/api only loads inside Raycast, so tests get a stand-in whose LocalStorage is globalThis.stored.
import { registerHooks } from "node:module";

globalThis.stored = {};
const stub = `
export const Color = { SecondaryText: "grey", Green: "green", Red: "red" };
export const LocalStorage = {
  allItems: async () => ({ ...globalThis.stored }),
  getItem: async (key) => globalThis.stored[key],
  setItem: async (key, value) => { globalThis.stored[key] = value; },
  removeItem: async (key) => { delete globalThis.stored[key]; },
};`;
registerHooks({
  resolve: (specifier, context, next) =>
    specifier === "@raycast/api"
      ? { url: `data:text/javascript,${encodeURIComponent(stub)}`, shortCircuit: true }
      : next(specifier === "./steam" ? "./steam.ts" : specifier, context),
});
