import { DEFAULT_BASE_URL } from "./urls"

/**
 * The origin every request and link is built on: always the live app,
 * 53degrees.app, including while the extension is loaded with `ray develop`.
 * Raycast's reviewers and anyone testing the Store build load it that way, so
 * a development-only address would leave them with a sign-in that can't work.
 * There's no setting for it, so the Store version can only ever talk to 53°.
 */
export function baseUrl(): string {
	return DEFAULT_BASE_URL
}
