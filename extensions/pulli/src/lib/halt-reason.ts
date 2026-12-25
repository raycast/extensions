// Human copy for a fetch's halt code. Pulli sends the code as an open string,
// so a code this build doesn't know reads as generic copy.
// Silent halts are status labels, not failures — treat them as neutral.

import type { ChecksumVerification } from "./generated/v1.generated";

const SILENT_HALTS = new Set(["FETCH:USER_STOPPED", "FETCH:SCHEDULER_PAUSED", "FETCH:PREEMPTED", "FETCH:APP_SHUTDOWN"]);

// The caveat a Completed row carries from its checksum stamp. A mismatch keeps
// the file and completes, so this copy is the only sign the bytes are not the
// publisher's.
const CHECKSUM_CAVEAT_CODES: Partial<Record<ChecksumVerification, string>> = {
	expected_but_unresolved: "FETCH:CHECKSUM_UNVERIFIED",
	mismatch: "FETCH:CHECKSUM_MISMATCHED",
};

const MESSAGES: Record<string, string> = {
	// Silent halts
	"FETCH:USER_STOPPED": "Stopped",
	"FETCH:SCHEDULER_PAUSED": "Paused by the schedule",
	"FETCH:PREEMPTED": "Waiting for an open slot",
	"FETCH:APP_SHUTDOWN": "Stopped on app exit",

	// Network
	"NETWORK:OFFLINE": "Waiting for internet connection…",
	"NETWORK:PROXY_UNUSABLE": "Proxy in Network preferences can't be used",
	"NETWORK:TIMEOUT": "Connection timed out",
	"NETWORK:REFUSED": "Server refused the connection",
	"NETWORK:DNS": "Couldn't find the server",
	"NETWORK:RESET": "Connection was interrupted",
	"NETWORK:TLS": "Secure connection failed",
	"NETWORK:IO": "Connection dropped",
	"NETWORK:BODY_STREAM": "The connection was interrupted",
	"NETWORK:UNKNOWN": "Unknown network problem",
	"NETWORK:BLOCKED": "Can't fetch local addresses",

	// Server (non-HTTP)
	"SERVER:AUTH_REQUIRED": "This file requires login",
	"SERVER:ACCESS_DENIED": "You don't have access to this file",
	"SERVER:LINK_EXPIRED": "This link expired",
	"SERVER:NO_RANGES": "Server doesn't support resuming",
	"SERVER:TOO_MANY_REDIRECTS": "Too many redirects",
	"SERVER:WEB_PAGE_INSTEAD_OF_FILE": "Got a web page instead of the file",
	"SERVER:PROTOCOL_ERROR": "Server sent an invalid response",

	// Disk
	"DISK:ERROR": "Couldn't save to disk",
	"DISK:INSUFFICIENT": "Not enough disk space",
	"DISK:TEMP_VOLUME_UNAVAILABLE": "Temporary folder isn't available",

	// Torrent (BitTorrent transport)
	"TORRENT:NO_PEERS": "No peers found, try again",
	"TORRENT:CORRUPT": "Torrent data is corrupt. Start over",
	"TORRENT:UNAVAILABLE": "Torrent is unavailable, try again",
	"TORRENT:METAINFO_MISSING": "Add this torrent again to fetch it",

	// Tools / media
	"TOOL:YT_DLP_MISSING": "yt-dlp is not installed",
	"TOOL:FFMPEG_MISSING": "ffmpeg is not installed",
	"TOOL:STALE": "YouTube changed something. Update yt-dlp",
	"MEDIA:DRM": "This video is DRM-protected and can't be fetched",
	"MEDIA:RATE_LIMITED": "Server asked to slow down. Try again later",
	"MEDIA:UNAVAILABLE": "This video is private, removed, or unavailable",
	"MEDIA:UNSUPPORTED": "This URL is not supported",
	"FETCH:INVALID_INPUT": "This source isn't valid",
	"FETCH:SOURCE_REQUIRES_READD": "This link changed too much to restart. Remove it and add it again.",

	// Integrity
	"FETCH:INTEGRITY_RANGE_LOST": "Server dropped resume support",
	"FETCH:INTEGRITY_URL_CHANGED": "The URL changed. Start over",
	"FETCH:INTEGRITY_FILE_CHANGED": "File changed on the server. Start over",
	"FETCH:INTEGRITY_CORRUPTED": "Data is corrupted. Start over",
	"FETCH:INTEGRITY_MISSING_VALIDATORS": "Server can't confirm the file is unchanged",
	"FETCH:CHECKSUM_FAILED": "File verification failed",
	"FETCH:CHECKSUM_UNVERIFIED": "Couldn't verify the publisher checksum",
	"FETCH:CHECKSUM_MISMATCHED": "File doesn't match the publisher checksum",
	"FETCH:CHUNK_RECOVERY_FAILED": "Couldn't resume. Start over",
	"FETCH:CHUNK_SIZE_MISMATCH": "Incomplete fetch. Start over",

	// Lifecycle
	"FETCH:MAX_RETRIES": "Connection keeps failing",
	"FETCH:PREFLIGHT_FAILED": "Couldn't reach the server",

	// Delivery to a configured destination
	"DELIVERY:DESTINATION_FULL": "Not enough space at the destination",
	"DELIVERY:DESTINATION_UNAVAILABLE": "Couldn't reach the destination",
	"DELIVERY:DESTINATION_AUTH_EXPIRED": "The destination login expired",
	"DELIVERY:UNSUPPORTED_FOR_COLLECTION": "This collection can't be delivered to a destination",
	"DELIVERY:FAILED": "Couldn't deliver to the destination",

	// Internal
	"INTERNAL:CONFIG": "Configuration error.",
	"INTERNAL:PANIC": "Something went wrong internally",
	"INTERNAL:PERMIT_DENIED": "Waiting for an open slot",
	"INTERNAL:CHUNK_CALC": "Couldn't plan the fetch",
	"INTERNAL:CHUNK_ASSEMBLY": "Couldn't assemble the file",
	"INTERNAL:INVALID_STATE": "Unexpected fetch state",

	// License store fault — same wire string as license ops.
	"LICENSE:STORAGE": "Couldn't read your license.",
};

const HTTP_STATUS_MESSAGES: Record<number, string> = {
	401: "Authentication required",
	403: "Access denied by the server",
	404: "File not found on the server",
	410: "File is no longer available",
	429: "Too many requests, try again later",
	500: "Server error",
	502: "Server is temporarily unavailable",
	503: "Server is temporarily unavailable",
};

const UNKNOWN_COPY = "Fetch stopped unexpectedly";

function copyForCode(code: string): string {
	const known = MESSAGES[code];
	if (known) return known;

	const httpMatch = /^SERVER:HTTP_(\d+)$/.exec(code);
	if (httpMatch) {
		const status = Number(httpMatch[1]);
		const specific = HTTP_STATUS_MESSAGES[status];
		if (specific) return specific;
		if (status >= 400 && status < 500) return "Request rejected by the server";
		if (status >= 500 && status < 600) return "Server error";
		return `Server returned status ${status}`;
	}

	return UNKNOWN_COPY;
}

/// A stop that leaves the row at rest until the user starts it, the same as one
/// that never ran. The other silent halts end without the user.
const RESTING_HALTS = new Set(["FETCH:USER_STOPPED", "FETCH:APP_SHUTDOWN"]);

export function isRestingHalt(code: string | null): boolean {
	return code !== null && RESTING_HALTS.has(code);
}

/// True for user/system pauses that are not failures.
export function isSilentHalt(code: string | null): boolean {
	return code !== null && SILENT_HALTS.has(code);
}

export function hasChecksumCaveat(checksumVerification: ChecksumVerification): boolean {
	return CHECKSUM_CAVEAT_CODES[checksumVerification] !== undefined;
}

/// One-line user copy for a halt code or the Completed checksum overlay
/// (`CHECKSUM_CAVEAT_CODES`).
export function formatHaltReason(code: string | null, checksumVerification?: ChecksumVerification): string | undefined {
	if (code !== null) return copyForCode(code);
	const caveat = checksumVerification && CHECKSUM_CAVEAT_CODES[checksumVerification];
	return caveat ? MESSAGES[caveat] : undefined;
}
