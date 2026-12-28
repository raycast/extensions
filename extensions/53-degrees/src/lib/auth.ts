/**
 * Signing in to 53° with OAuth (PKCE), as the person: one sign-in covers every
 * organization they belong to. Tokens live in Raycast's own store for the
 * extension.
 *
 * Signing in opens Raycast's authorization view, so only something the person
 * did may start it: launching a command, or pressing "Sign in". Widgets and
 * the menu bar refresh in the background and only ever reuse or refresh
 * tokens ({@link accessToken} with `interactive: false`).
 */
import { environment, OAuth } from "@raycast/api"
import { clearOrgCache } from "../data/org-cache"
import { endAccount, startAccount } from "./account"
import { baseUrl } from "./base-url"
import { parseApiError, SignedOutError } from "./errors"

const CLIENT_ID = "raycast"
const SCOPE = "openid profile email offline_access"

const client = new OAuth.PKCEClient({
	// Through raycast.com's redirect page, which reads the sign-in's state to
	// open whichever Raycast build started it. A fixed app link
	// (raycast:// or com.raycast:/) wasn't picked up by newer builds.
	redirectMethod: OAuth.RedirectMethod.Web,
	// Plain ASCII, not "53°": Raycast copies this into the sign-in's state,
	// which its redirect page decodes, and sign-in only completed once the
	// "°" was gone from it.
	providerName: "53 Degrees",
	providerIcon: "icon.png",
	providerId: "53-degrees",
	description: "Connect your 53° account",
})

type TokenResponse = {
	access_token: string
	refresh_token?: string
	id_token?: string
	expires_in?: number
	scope?: string
}

async function tokenRequest(params: Record<string, string>): Promise<TokenResponse> {
	trace("requesting a token", params.grant_type)
	const response = await fetch(`${baseUrl()}/api/auth/mcp/token`, {
		method: "POST",
		headers: {
			"Content-Type": "application/x-www-form-urlencoded",
			Accept: "application/json",
		},
		body: new URLSearchParams(params).toString(),
		signal: AbortSignal.timeout(15_000),
	})
	if (!response.ok) {
		const text = await response.text()
		trace("token request refused", { status: response.status, body: text })
		// Only a refused grant (400 invalid_grant, 401 invalid_client) ends the
		// sign-in. A busy or failing server (429, 5xx) is temporary: keep the
		// tokens and let the caller try again later.
		if (response.status === 400 || response.status === 401) {
			throw new SignedOutError()
		}
		throw parseApiError(response.status, parseJson(text), response.headers.get("Retry-After"))
	}
	return (await response.json()) as TokenResponse
}

function parseJson(text: string): unknown {
	try {
		return JSON.parse(text)
	} catch {
		return null
	}
}

async function store(response: TokenResponse, previousRefresh?: string): Promise<string> {
	await client.setTokens({
		accessToken: response.access_token,
		// Refresh tokens rotate on every refresh; keep the old one only if the
		// server didn't send a new one.
		refreshToken: response.refresh_token ?? previousRefresh,
		idToken: response.id_token,
		expiresIn: response.expires_in,
		scope: response.scope,
	})
	return response.access_token
}

// Logs one sign-in step to the `ray develop` terminal; silent on the Store
// build.
function trace(step: string, detail?: unknown): void {
	if (environment.isDevelopment) {
		console.log(`[53° sign-in] ${step}`, detail ?? "")
	}
}

// One sign-in at a time within a run: two would each open Raycast's
// authorization view with their own state, and the code that comes back
// answers only one of them.
let signingIn: Promise<string> | null = null

/**
 * Opens Raycast's authorization view and stores the tokens. Call it only from
 * something the person did. A second call while one is open waits for it.
 */
export function signIn(): Promise<string> {
	signingIn ??= runSignIn()
		.catch((error: unknown) => {
			trace("failed", error instanceof Error ? `${error.name}: ${error.message}` : String(error))
			throw error
		})
		.finally(() => {
			signingIn = null
		})
	return signingIn
}

async function runSignIn(): Promise<string> {
	const request = await client.authorizationRequest({
		endpoint: `${baseUrl()}/api/auth/mcp/authorize`,
		clientId: CLIENT_ID,
		scope: SCOPE,
	})
	trace("opening the authorization view", {
		base: baseUrl(),
		redirectURI: request.redirectURI,
	})
	const { authorizationCode } = await client.authorize(request)
	trace("Raycast handed back a code")
	const response = await tokenRequest({
		grant_type: "authorization_code",
		code: authorizationCode,
		code_verifier: request.codeVerifier,
		// Raycast's web redirect, https://raycast.com/redirect?packageName=Extension,
		// which the server registered for this client.
		redirect_uri: request.redirectURI,
		client_id: CLIENT_ID,
	})
	trace("token issued")
	// Member ids, stages and results cached for whoever signed in before.
	clearOrgCache()
	startAccount()
	return store(response)
}

/** Forgets the tokens, so the next run asks to sign in again. */
export async function signOut(): Promise<void> {
	clearOrgCache()
	endAccount()
	await client.removeTokens()
}

/**
 * Forgets the sign-in a refused request was made with, and only that one. A
 * 401 can arrive after the person signed in again or another run refreshed
 * the tokens; the sign-in stored by then is valid and stays.
 */
export async function signOutIfCurrent(accessToken: string): Promise<void> {
	if ((await client.getTokens())?.accessToken === accessToken) {
		await signOut()
	}
}

/**
 * Whether a sign-in is stored. Logging out from Raycast's settings removes the
 * tokens without running {@link signOut}, so when there are none this also
 * forgets the sign-in's marker and cache: nothing loaded under it shows again.
 */
export async function hasSignIn(): Promise<boolean> {
	const tokens = await client.getTokens()
	if (tokens?.accessToken || tokens?.refreshToken) return true
	clearOrgCache()
	endAccount()
	return false
}

// One refresh at a time within a run: refresh tokens rotate, so two refreshes
// racing with the same token would leave one of them signed out.
let refreshing: Promise<string> | null = null

// Whether the stored sign-in is still the one a refresh started from. Sign-out
// (here, in another command or from Raycast's settings) removes it, and a new
// sign-in replaces it, while the refresh request is in flight.
async function stillCurrent(refreshToken: string): Promise<boolean> {
	return (await client.getTokens())?.refreshToken === refreshToken
}

async function refresh(refreshToken: string): Promise<string> {
	let response: TokenResponse
	try {
		response = await tokenRequest({
			grant_type: "refresh_token",
			refresh_token: refreshToken,
			client_id: CLIENT_ID,
		})
	} catch (error) {
		// A refused refresh means the sign-in has ended (revoked, or unused for
		// 30 days). Forget it so the next launch asks again, cleanly, unless a
		// newer sign-in has taken its place meanwhile.
		if (error instanceof SignedOutError && (await stillCurrent(refreshToken))) {
			await signOut()
		}
		throw error
	}
	if (!(await stillCurrent(refreshToken))) {
		// Signed out, or signed in again, while the request ran: never write
		// the ended sign-in's tokens back. Use the newer sign-in if there is one.
		const tokens = await client.getTokens()
		if (tokens?.accessToken && !tokens.isExpired()) return tokens.accessToken
		throw new SignedOutError()
	}
	return store(response, refreshToken)
}

/**
 * A valid access token: the stored one, refreshed when it has expired. With
 * `interactive`, a missing sign-in opens the authorization view; without,
 * it throws {@link SignedOutError} for the caller to show a "Sign in" action.
 */
export async function accessToken({ interactive }: { interactive: boolean }): Promise<string> {
	const tokens = await client.getTokens()
	if (tokens?.accessToken && !tokens.isExpired()) {
		return tokens.accessToken
	}
	if (tokens?.refreshToken) {
		refreshing ??= refresh(tokens.refreshToken).finally(() => {
			refreshing = null
		})
		try {
			return await refreshing
		} catch (error) {
			if (!interactive) throw error
		}
	}
	if (!interactive) {
		throw new SignedOutError()
	}
	return signIn()
}
