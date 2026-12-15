// Lets `node --test` run the TypeScript sources directly: resolves the "@/" alias and replaces
// "@raycast/api", which only exists inside Raycast.
import { existsSync } from "node:fs";
import { registerHooks } from "node:module";

const src = new URL("../src/", import.meta.url);
const raycastApi = `data:text/javascript,${encodeURIComponent(
  'export const environment = { isDevelopment: false }; export const getPreferenceValues = () => ({ xApiKey: "test-key" });',
)}`;

registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier === "@raycast/api") return { url: raycastApi, format: "module", shortCircuit: true };

    if (specifier.startsWith("@/")) {
      const file = new URL(`${specifier.slice(2)}.ts`, src);
      return nextResolve(existsSync(file) ? file.href : new URL(`${specifier.slice(2)}/index.ts`, src).href, context);
    }

    return nextResolve(specifier, context);
  },
});
