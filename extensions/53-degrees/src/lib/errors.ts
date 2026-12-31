import type { ApiErrorCode } from "../api/types"

/**
 * A failed API call. `message` is the server's own, written for people, so
 * views show it as it is; `code` is what the extension branches on.
 */
export class ApiError extends Error {
	readonly code: ApiErrorCode
	readonly status: number
	/** Seconds to wait before trying again, for `rate_limited`. */
	readonly retryAfter: number | null

	constructor(code: ApiErrorCode, message: string, status: number, retryAfter: number | null = null) {
		super(message)
		this.name = "ApiError"
		this.code = code
		this.status = status
		this.retryAfter = retryAfter
	}
}

/**
 * There's no usable sign-in: none was made, or it was revoked or ran out.
 * Views answer it with a "Sign in" action, never by signing in on their own
 * from a background run.
 */
export class SignedOutError extends Error {
	constructor() {
		super("Sign in to 53° to continue.")
		this.name = "SignedOutError"
	}
}

const CODES: readonly ApiErrorCode[] = [
	"unauthorised",
	"forbidden",
	"not_found",
	"plan_feature",
	"plan_limit",
	"rate_limited",
	"invalid_request",
	"conflict",
	"internal",
]

function codeForStatus(status: number): ApiErrorCode {
	if (status === 401) return "unauthorised"
	if (status === 403) return "forbidden"
	if (status === 404) return "not_found"
	if (status === 409) return "conflict"
	if (status === 422 || status === 400) return "invalid_request"
	if (status === 429) return "rate_limited"
	return "internal"
}

/**
 * Reads a failed response into an {@link ApiError}: the server's code and
 * message when the body has them, or a plain message from the status when
 * something in between answered instead (a proxy, a timeout page).
 */
export function parseApiError(status: number, body: unknown, retryAfterHeader: string | null): ApiError {
	const parsedRetry = retryAfterHeader ? Number(retryAfterHeader) : Number.NaN
	const retryAfter = Number.isFinite(parsedRetry) ? parsedRetry : null
	const error = body && typeof body === "object" && "error" in body ? (body as { error: unknown }).error : null
	if (error && typeof error === "object") {
		const { code, message } = error as { code?: unknown; message?: unknown }
		if (
			typeof code === "string" &&
			(CODES as readonly string[]).includes(code) &&
			typeof message === "string" &&
			message.length > 0
		) {
			return new ApiError(code as ApiErrorCode, message, status, retryAfter)
		}
	}
	const code = codeForStatus(status)
	const message =
		code === "unauthorised"
			? "Your sign-in has ended. Sign in to 53° again."
			: code === "rate_limited"
				? "Too many requests to 53°. Try again in a minute."
				: `53° couldn't complete the request (${status}). Try again shortly.`
	return new ApiError(code, message, status, retryAfter)
}

/** A message to show for anything thrown, without stack traces or codes. */
export function messageOf(error: unknown): string {
	if (error instanceof ApiError || error instanceof SignedOutError) {
		return error.message
	}
	if (error instanceof Error && error.name === "TimeoutError") {
		return "53° took too long to answer. Try again shortly."
	}
	if (error instanceof TypeError) {
		return "Couldn't reach 53°. Check your connection and try again."
	}
	return "Something went wrong. Try again shortly."
}

/** Whether an error means the person has to sign in again. */
export function needsSignIn(error: unknown): boolean {
	return error instanceof SignedOutError || (error instanceof ApiError && error.code === "unauthorised")
}

const MAX_RATE_LIMIT_WAIT_MS = 5_000

/**
 * How long to wait before retrying a rate-limited request, in ms: what the
 * server's `Retry-After` asks (a second when it doesn't say), plus up to a
 * second's `spread` so a burst doesn't come back all at once, and never more
 * than 5 seconds, to stay inside a widget run's time.
 */
export function rateLimitWait(retryAfterSeconds: number | null, spread = Math.random()): number {
	const base = (retryAfterSeconds ?? 1) * 1000
	return Math.min(base + spread * 1000, MAX_RATE_LIMIT_WAIT_MS)
}
