import { webcrypto } from "node:crypto";

// libsodium's ESM build reads globalThis.crypto.getRandomValues while it loads and throws if it is missing.
// Some Raycast runtimes do not expose it, so fall back to Node's Web Crypto before libsodium is imported.
if (typeof globalThis.crypto?.getRandomValues !== "function") {
	Object.defineProperty(globalThis, "crypto", { value: webcrypto, configurable: true, writable: true });
}
