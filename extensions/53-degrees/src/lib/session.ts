/**
 * The one way the extension talks to 53°: a signed-in session that knows the
 * person's organizations, a client bound to one organization, and
 * {@link fanOut}, which runs a read across every organization that can answer
 * it, in parallel, and keeps a note for each one that can't.
 */
import { LocalStorage } from "@raycast/api"
import type { FeatureKey, ListOf, Org } from "../api/types"
import { accessToken, signOut } from "./auth"
import { baseUrl } from "./base-url"
import { ApiError, messageOf, parseApiError } from "./errors"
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
}

type RequestOptions = {
	method?: "GET" | "POST" | "PATCH" | "PUT"
	query?: Query
	body?: unknown
}

// Under Raycast's 30-second limit on a widget run, with room for a retry.
const REQUEST_TIMEOUT_MS = 12_000

async function send<T>(
	session: Pick<Session, "base" | "token" | "via">,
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
		signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
	})
	const text = await response.text()
	let json: unknown = null
	try {
		json = text ? JSON.parse(text) : null
	} catch {
		json = null
	}
	if (!response.ok) {
		const error = parseApiError(
			response.status,
			json,
			response.headers.get("Retry-After")
		)
		if (error.code === "unauthorised") {
			// The sign-in was revoked or has ended: forget it so the next run
			// shows "Sign in" instead of failing the same way.
			await signOut()
		}
		throw error
	}
	return json as T
}

/**
 * Signs in (or reuses the sign-in) and reads the person's organizations.
 * `interactive` may open Raycast's authorization view, so pass it only when
 * the person launched something; background runs pass `false`.
 */
export async function openSession({
	interactive,
	via,
}: {
	interactive: boolean
	via?: Via
}): Promise<Session> {
	const token = await accessToken({ interactive })
	const base = baseUrl()
	const { data } = await send<ListOf<Org>>(
		{ base, token },
		"/raycast/organizations",
		null
	)
	return { base, token, orgs: data, via }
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
		post: (path, body) =>
			send(session, path, org.id, { method: "POST", body: body ?? {} }),
		patch: (path, body) =>
			send(session, path, org.id, { method: "PATCH", body }),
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
	const settled = await Promise.allSettled(
		ready.map((org) => read(orgClient(session, org)))
	)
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
export async function defaultOrg(
	orgs: readonly Org[]
): Promise<Org | undefined> {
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
