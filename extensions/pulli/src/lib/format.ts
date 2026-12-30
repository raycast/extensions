// Sizes, speeds and time left as the Mac app words them: decimal units, with no
// decimals under a megabyte, one under a gigabyte and two from there up.

const BYTE_SCALES = [
	{ size: 1_000_000_000_000, unit: "TB", decimals: 2 },
	{ size: 1_000_000_000, unit: "GB", decimals: 2 },
	{ size: 1_000_000, unit: "MB", decimals: 1 },
	{ size: 1_000, unit: "kB", decimals: 0 },
] as const;

const BYTES = { size: 1, unit: "B", decimals: 0 } as const;

export function formatBytes(bytes: number): string {
	const scale = BYTE_SCALES.find(({ size }) => bytes >= size) ?? BYTES;
	return `${(bytes / scale.size).toFixed(scale.decimals)} ${scale.unit}`;
}

export function formatSpeed(bytesPerSecond: number): string {
	return `${formatBytes(bytesPerSecond)}/s`;
}

const TIME_SCALES = [
	{ seconds: 3_600, unit: "Hour" },
	{ seconds: 60, unit: "Minute" },
] as const;

const SECONDS = { seconds: 1, unit: "Second" } as const;

/// The largest whole unit that fits, so 119 seconds reads as one minute.
export function formatDuration(totalSeconds: number): string {
	const scale = TIME_SCALES.find(({ seconds }) => totalSeconds >= seconds) ?? SECONDS;
	const count = Math.floor(totalSeconds / scale.seconds);
	return `${count} ${scale.unit}${count > 1 ? "s" : ""}`;
}
