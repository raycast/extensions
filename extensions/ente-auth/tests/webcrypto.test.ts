import { ensureWebCrypto } from "../src/cloud/webcrypto";

describe("ensureWebCrypto", () => {
	it("populates crypto when missing", () => {
		const target: Record<string, unknown> = {};
		ensureWebCrypto(target);

		const cryptoObj = target.crypto as Crypto;
		expect(typeof cryptoObj?.getRandomValues).toBe("function");
		const buf = new Uint8Array(16);
		cryptoObj.getRandomValues(buf);
		expect(buf.some((byte) => byte !== 0)).toBe(true);
	});

	it("handles non-writable configurable getter returning undefined", () => {
		const target: Record<string, unknown> = {};
		Object.defineProperty(target, "crypto", {
			get: () => undefined,
			configurable: true,
		});

		ensureWebCrypto(target);

		const cryptoObj = target.crypto as Crypto;
		expect(typeof cryptoObj?.getRandomValues).toBe("function");
	});

	it("adds getRandomValues to a partial crypto object without replacing it", () => {
		const existing = { marker: "keep-me" };
		const target: Record<string, unknown> = { crypto: existing };

		ensureWebCrypto(target);

		expect(target.crypto).toBe(existing);
		const buf = new Uint8Array(8);
		(target.crypto as Crypto).getRandomValues(buf);
		expect(buf.some((byte) => byte !== 0)).toBe(true);
	});

	it("preserves an existing getRandomValues implementation", () => {
		const customGetRandomValues = jest.fn(<T extends ArrayBufferView>(arr: T) => arr);
		const existing = { getRandomValues: customGetRandomValues };
		const target: Record<string, unknown> = { crypto: existing };

		ensureWebCrypto(target);

		expect(target.crypto).toBe(existing);
		expect((target.crypto as Crypto).getRandomValues).toBe(customGetRandomValues);
	});
});
