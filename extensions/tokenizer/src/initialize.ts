import { init } from "tiktoken/init";

// A default import makes the bundler enumerate every byte of the shared
// Uint8Array to create named exports. Read the CommonJS value directly.
// eslint-disable-next-line @typescript-eslint/no-require-imports
const wasm: Uint8Array<ArrayBuffer> = require("tiktoken/tiktoken_bg.wasm?module");

let initialized: Promise<void> | undefined;

export function initialize() {
  return (initialized ??= init((imports) => WebAssembly.instantiate(wasm, imports)).catch((error) => {
    initialized = undefined;
    throw error;
  }));
}
