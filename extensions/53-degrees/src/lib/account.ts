/**
 * Which sign-in the cached results on this Mac belong to. Raycast keeps a
 * view's last results between launches, so after one person signs out and
 * another signs in, the next launch would open on the first person's records.
 * Each sign-in gets a fresh marker, sign-out drops it, and results are tagged
 * with the marker they were loaded under and shown only while it still holds.
 */
import { Cache } from "@raycast/api"

const cache = new Cache({ namespace: "account" })
const KEY = "sign-in"

/** The current sign-in's marker; empty before the first sign-in. */
export function currentAccount(): string {
	return cache.get(KEY) ?? ""
}

/** A new sign-in: results loaded under any earlier one stop showing. */
export function startAccount(): void {
	cache.set(KEY, crypto.randomUUID())
}

/** Signed out: nothing cached shows until someone signs in again. */
export function endAccount(): void {
	cache.remove(KEY)
}
