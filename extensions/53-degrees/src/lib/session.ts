/**
 * The one way the extension talks to 53°: a signed-in session that knows the
 * person's organizations, a client bound to one organization, and
 * {@link fanOut}, which runs a read across every organization that can answer
 * it, in parallel, and keeps a note for each one that can't.
 */
import { LocalStorage } from "@raycast/api"
import type { FeatureKey, ListOf, Org } from "../api/types"
import { accessToken, signOutIfCurrent } from "./auth"
import { baseUrl } from "./base-url"
import { ApiError, messageOf, parseApiError, rateLimitWait } from "./errors"
import { type OrgNote, partitionOrgs, pickDefaultOrg } from "./orgs"
import { apiUrl, type GoEntity, goLink, type Query } from "./urls"

/** Sent on every Raycast AI call; the server opens those only on Landing. */
type Via = "ai"

export type Session = {
	base: string
	token: string
	/** Every organization the person belongs to, usable or not. */
	orgs: Org[]
	via?: Via
	/**
	 * When the whole load must be done by (epoch ms), for a run with a hard
	 * time limit such as a widget's. Every request and rate-limit wait fits
	 * inside what's left, so the load fails in time to show why.
	 */
	deadline?: number
}

type RequestOptions = {
	method?: "GET" | "POST" | "PATCH" | "PUT"
	query?: Query
	body?: unknown
}

// One request's limit. A run with its own limit (a widget's) also passes a
// deadline that every request shares; see `Session.deadline`.
const REQUEST_TIMEOUT_MS = 12_000

// What's left before `deadline`, as the timeout an error says it hit.
function timeLeft(deadline: number | undefined): number {
	if (deadline === undefined) return Number.POSITIVE_INFINITY
	const left = deadline - Date.now()
	if (left <= 0) {
		const error = new Error("The load ran out of time.")
		error.name = "TimeoutError"
		throw error
	}
	return left
}

// A refresh asks every organization at once, so when the rate limit says
// "wait", the whole burst does: each request waits what the server asks (at
// most 5 seconds, spread a little so they don't all come back together) and
// tries up to twice more. The server refuses before doing any work, so a
// write is as safe to retry as a read.
const RATE_LIMIT_RETRIES = 2

async function send<T>(
	session: Pick<Session, "base" | "token" | "via" | "deadline">,
	path: string,
	orgId: string | null,
	options: RequestOptions = {}
): Promise<T> {
	for (let attempt = 0; ; attempt++) {
		try {
			return await sendOnce<T>(session, path, orgId, options)
		} catch (error) {
			if (!(error instanceof ApiError && error.code === "rate_limited") || attempt >= RATE_LIMIT_RETRIES) {
				throw error
			}
			const wait = rateLimitWait(error.retryAfter)
			// No time left to wait and try again: say it was the rate limit.
			if (wait >= timeLeft(session.deadline)) throw error
			await new Promise((resolve) => setTimeout(resolve, wait))
		}
	}
}

async function sendOnce<T>(
	session: Pick<Session, "base" | "token" | "via" | "deadline">,
	path: string,
	orgId: string | null,
	{ method = "GET", query, body }: RequestOptions = {}
): Promise<T> {
	const headers: Record<string, string> = {
		Authorization: `Bearer ${session.token}`,
		Accept: "application/json",
	}
	if (orgId) headers["X-53-Organization"] = orgId
	if (session.via) headers["X-53-Via"] = session.via
	if (body !== undefined) headers["Content-Type"] = "application/json"

	const response = await fetch(apiUrl(session.base, path, query), {
		method,
		headers,
		body: body === undefined ? undefined : JSON.stringify(body),
		signal: AbortSignal.timeout(Math.min(REQUEST_TIMEOUT_MS, timeLeft(session.deadline))),
	})
	const text = await response.text()
	let json: unknown = null
	try {
		json = text ? JSON.parse(text) : null
	} catch {
		json = null
	}
	if (!response.ok) {
		const error = parseApiError(response.status, json, response.headers.get("Retry-After"))
		if (error.code === "unauthorised") {
			// The sign-in was revoked or has ended: forget it so the next run
			// shows "Sign in" instead of failing the same way. Only if it's still
			// the stored one: a newer sign-in or refresh may have replaced it.
			await signOutIfCurrent(session.token)
		}
		throw error
	}
	return json as T
}

/**
 * Signs in (or reuses the sign-in) and reads the person's organizations.
 * `interactive` may open Raycast's authorization view, so pass it only when
 * the person launched something; background runs pass `false`. `deadline`
 * bounds every request the session makes (see {@link Session}).
 */
export async function openSession({
	interactive,
	via,
	deadline,
}: {
	interactive: boolean
	via?: Via
	deadline?: number
}): Promise<Session> {
	const token = await accessToken({ interactive })
	const base = baseUrl()
	const { data } = await send<ListOf<Org>>({ base, token, deadline }, "/raycast/organizations", null)
	return { base, token, orgs: data, via, deadline }
}

/** Requests bound to one organization, as the signed-in person. */
export type OrgClient = {
	org: Org
	get<T>(path: string, query?: Query): Promise<T>
	post<T>(path: string, body?: unknown): Promise<T>
	patch<T>(path: string, body: unknown): Promise<T>
	/** The `/go` link that opens one of this organization's records. */
	link(entity: GoEntity, id: string): string
}

export function orgClient(session: Session, org: Org): OrgClient {
	return {
		org,
		get: (path, query) => send(session, path, org.id, { query }),
		post: (path, body) => send(session, path, org.id, { method: "POST", body: body ?? {} }),
		patch: (path, body) => send(session, path, org.id, { method: "PATCH", body }),
		link: (entity, id) => goLink(session.base, org.id, entity, id),
	}
}

/** One organization's answer. */
type OrgResult<T> = { org: Org; data: T }

/**
 * Every organization's answers, and a note for each organization that
 * couldn't give one: unavailable, or its request failed.
 */
export type FanOut<T> = {
	results: OrgResult<T>[]
	notes: OrgNote[]
	/** Whether to tag each item with its organization's name. */
	multipleOrgs: boolean
}

/**
 * Runs `read` for every organization where `features` are available, in
 * parallel. A failure in one organization becomes a note with the server's
 * message and doesn't stop the others; an ended sign-in stops them all, as
 * it would fail everywhere.
 */
export async function fanOut<T>(
	session: Session,
	features: readonly FeatureKey[],
	read: (client: OrgClient) => Promise<T>
): Promise<FanOut<T>> {
	const { ready, notes } = partitionOrgs(session.orgs, features)
	const settled = await Promise.allSettled(ready.map((org) => read(orgClient(session, org))))
	const results: OrgResult<T>[] = []
	settled.forEach((outcome, index) => {
		const org = ready[index]
		if (!org) return
		if (outcome.status === "fulfilled") {
			results.push({ org, data: outcome.value })
			return
		}
		const error = outcome.reason
		if (error instanceof ApiError && error.code === "unauthorised") {
			throw error
		}
		notes.push({ org, message: messageOf(error) })
	})
	return { results, notes, multipleOrgs: session.orgs.length > 1 }
}

const LAST_ORG_KEY = "last-org-id"

/** The organization a form starts on: the last one used, if it still can. */
export async function defaultOrg(orgs: readonly Org[]): Promise<Org | undefined> {
	const lastUsed = await LocalStorage.getItem<string>(LAST_ORG_KEY)
	return pickDefaultOrg(orgs, lastUsed)
}

/** Remembers the organization something was just made in. */
export async function rememberOrg(org: Org): Promise<void> {
	await LocalStorage.setItem(LAST_ORG_KEY, org.id)
}

/**
 * A client for one organization the person picked, without reading the
 * organization list again: for actions on items already on screen.
 */
export async function actIn(org: Org, via?: Via): Promise<OrgClient> {
	const token = await accessToken({ interactive: true })
	return orgClient({ base: baseUrl(), token, orgs: [org], via }, org)
}

/** The `/go` link that opens a record in its organization. */
export function linkTo(org: Org, entity: GoEntity, id: string): string {
	return goLink(baseUrl(), org.id, entity, id)
}
