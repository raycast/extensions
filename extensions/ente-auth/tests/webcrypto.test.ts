import { webcrypto } from "node:crypto";

const original = Object.getOwnPropertyDescriptor(globalThis, "crypto");

afterEach(() => {
	if (original) {
		Object.defineProperty(globalThis, "crypto", original);
	} else {
		Reflect.deleteProperty(globalThis, "crypto");
	}
});

test("provides Node Web Crypto when the runtime has no global crypto", async () => {
	Reflect.deleteProperty(globalThis, "crypto");
	await jest.isolateModulesAsync(async () => {
		await import("../src/cloud/webcrypto");
		expect(globalThis.crypto).toBe(webcrypto);
	});
});

test("preserves an existing secure random source", async () => {
	const existing = { getRandomValues: jest.fn() };
	Object.defineProperty(globalThis, "crypto", { value: existing, configurable: true });
	await jest.isolateModulesAsync(async () => {
		await import("../src/cloud/webcrypto");
		expect(globalThis.crypto).toBe(existing);
	});
});
