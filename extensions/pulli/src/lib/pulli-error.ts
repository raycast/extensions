import type { ErrorCode } from "./generated/v1.generated";

/// Failures the extension raises itself, beside the ones Pulli answers with.
type ClientErrorCode = "not_running" | "timeout" | "transport" | "protocol" | "unreadable";

export type PulliErrorCode = ErrorCode | ClientErrorCode;

/// A failed call to Pulli. `message` is written for the person reading it, so
/// a toast or an empty view can show it as is.
export class PulliError extends Error {
	readonly code: PulliErrorCode;
	constructor(code: PulliErrorCode, message: string) {
		super(message);
		this.name = "PulliError";
		this.code = code;
	}
}

/// Nothing serves Pulli's socket: Pulli is closed, or CLI & local
/// integrations is off.
export function notListening(): PulliError {
	return new PulliError(
		"not_running",
		"Open Pulli and turn on CLI & local integrations in Preferences → Connected apps. It needs Pulli Pro.",
	);
}

function hasCode(error: unknown, ...codes: PulliErrorCode[]): boolean {
	return error instanceof PulliError && codes.includes(error.code);
}

export function isNotListening(error: unknown): boolean {
	return hasCode(error, "not_running");
}

export function hasTimedOut(error: unknown): boolean {
	return hasCode(error, "timeout");
}

export function needsPulliUpdate(error: unknown): boolean {
	return hasCode(error, "capability_unsupported", "api_version_unsupported");
}

export function isUnreadableError(error: unknown): boolean {
	return hasCode(error, "unreadable");
}

/// Asking again can't help: the user has to open, switch on or update Pulli.
export function shouldStopPolling(error: unknown): boolean {
	return needsPulliUpdate(error) || isNotListening(error);
}
