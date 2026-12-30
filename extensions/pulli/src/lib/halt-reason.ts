// Halt classification and fallback copy. Pulli sends `detail.halt_kind`
// (`stopped` | `waiting` | `failed`) and `detail.halt_message` alongside
// `detail.halt_code`; older builds or unknown kinds degrade gracefully per row.

import type { ChecksumVerification } from "./generated/v1.generated";

// The caveat a Completed row carries from its checksum stamp. A mismatch keeps
// the file and completes, so this copy is the only sign the bytes are not the
// publisher's.
const CHECKSUM_CAVEAT_MESSAGES: Partial<Record<ChecksumVerification, string>> = {
	expected_but_unresolved: "Couldn't verify checksum",
	mismatch: "File doesn't match checksum",
};

const UNKNOWN_COPY = "Fetch stopped unexpectedly";

/// A stop that leaves the row at rest until the user starts it (user stop or
/// clean app quit).
export function isStoppedHalt(kind?: string | null): boolean {
	return kind === "stopped";
}

/// A pause Pulli ends on its own once the schedule, slot, or connection returns.
export function isWaitingHalt(kind?: string | null): boolean {
	return kind === "waiting";
}

export function hasChecksumCaveat(checksumVerification: ChecksumVerification): boolean {
	return CHECKSUM_CAVEAT_MESSAGES[checksumVerification] !== undefined;
}

/// One-line user copy for a halt (`detail.halt_message`, with a generic
/// fallback for older hosts) or the Completed checksum overlay.
export function formatHaltReason(
	code: string | null,
	message?: string | null,
	checksumVerification?: ChecksumVerification,
): string | undefined {
	if (code !== null) return message || UNKNOWN_COPY;
	return checksumVerification ? CHECKSUM_CAVEAT_MESSAGES[checksumVerification] : undefined;
}
