import { webcrypto } from "node:crypto";

export function ensureWebCrypto(target: Record<string, unknown> = globalThis): void {
	const current = target.crypto as { getRandomValues?: unknown } | undefined;
	if (typeof current?.getRandomValues === "function") {
		return;
	}

	if (!current) {
		const descriptor = Object.getOwnPropertyDescriptor(target, "crypto");
		if (!descriptor || descriptor.writable || descriptor.set) {
			target.crypto = webcrypto;
		} else if (descriptor.configurable) {
			Object.defineProperty(target, "crypto", {
				value: webcrypto,
				configurable: true,
				writable: true,
			});
		}
		return;
	}

	const getRandomValuesDescriptor = Object.getOwnPropertyDescriptor(current, "getRandomValues");
	const boundGetRandomValues = webcrypto.getRandomValues.bind(webcrypto);
	if (!getRandomValuesDescriptor || getRandomValuesDescriptor.writable || getRandomValuesDescriptor.set) {
		current.getRandomValues = boundGetRandomValues;
	} else if (getRandomValuesDescriptor.configurable) {
		Object.defineProperty(current, "getRandomValues", {
			value: boundGetRandomValues,
			configurable: true,
			writable: true,
		});
	}
}

ensureWebCrypto();
