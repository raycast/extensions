import { environment } from "@raycast/api"
import { DEFAULT_BASE_URL, DEV_BASE_URL } from "./urls"

/**
 * The origin every request and link is built on: the local dev server while
 * the extension is loaded with `ray develop`, and 53degrees.app once it's
 * installed from the Store. There's no setting for it, so the Store version
 * can only ever talk to 53°.
 */
export function baseUrl(): string {
	return environment.isDevelopment ? DEV_BASE_URL : DEFAULT_BASE_URL
}
