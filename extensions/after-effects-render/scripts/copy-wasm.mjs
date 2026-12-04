// Copies aep-facts' WebAssembly into assets/, since Raycast bundles JavaScript but not .wasm files.
import { copyFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";

const require = createRequire(import.meta.url);
const pkg = dirname(require.resolve("aep-facts/package.json"));
copyFileSync(join(pkg, "aep_facts_bg.wasm"), new URL("../assets/aep_facts_bg.wasm", import.meta.url));
