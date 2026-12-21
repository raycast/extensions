/**
 * Every address the extension builds: the API's, and the `/go` link that
 * opens a record in the browser. App URLs don't name the organization, so a
 * plain dashboard link opens in whichever organization the browser last
 * used; `/go` switches to the right one first, and sends a signed-out person
 * through sign-in and back.
 */

export const DEFAULT_BASE_URL = "https://53degrees.app"

/**
 * Where the extension points while it's loaded with `ray develop`: the web
 * app's dev server, which forwards `/api/v1` and `/api/auth` to Convex.
 */
export const DEV_BASE_URL = "http://localhost:3000"

/** A query string's values; `undefined` leaves a key out. */
export type Query = Record<string, string | number | boolean | undefined>

/** An API route's full address, with its query string. */
export function apiUrl(base: string, path: string, query?: Query): string {
	const url = new URL(
		`/api/v1${path.startsWith("/") ? path : `/${path}`}`,
		base
	)
	for (const [key, value] of Object.entries(query ?? {})) {
		if (value !== undefined) {
			url.searchParams.set(key, String(value))
		}
	}
	return url.toString()
}

/**
 * The record types `/go` opens, by the entity names its destinations use
 * (`notification-destination.ts` in the web app).
 */
export type GoEntity =
	| "tasks"
	| "projects"
	| "contacts"
	| "deals"
	| "docs"
	| "missions"
	| "moonshots"
	| "meetingBookings"
	| "brainSpace"
	| "room"
	| "org"
	| (string & {})

/** The link that opens a record in the browser, in its organization. */
export function goLink(
	base: string,
	orgId: string,
	entity: GoEntity,
	id: string
): string {
	const url = new URL("/go", base)
	url.searchParams.set("org", orgId)
	url.searchParams.set("entity", entity)
	url.searchParams.set("id", id)
	return url.toString()
}
