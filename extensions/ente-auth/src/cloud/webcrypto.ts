import { webcrypto } from "node:crypto";

// libsodium's ESM build checks for Web Crypto during module initialization.
if (typeof globalThis.crypto?.getRandomValues !== "function") {
	Object.defineProperty(globalThis, "crypto", { value: webcrypto, configurable: true });
}
