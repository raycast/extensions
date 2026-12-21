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
import { SignedOutError } from "./errors"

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

async function tokenRequest(
	params: Record<string, string>
): Promise<TokenResponse> {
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
		trace("token request refused", {
			status: response.status,
			body: await response.text(),
		})
		throw new SignedOutError()
	}
	return (await response.json()) as TokenResponse
}

async function store(
	response: TokenResponse,
	previousRefresh?: string
): Promise<string> {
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
			trace(
				"failed",
				error instanceof Error
					? `${error.name}: ${error.message}`
					: String(error)
			)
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

// One refresh at a time within a run: refresh tokens rotate, so two refreshes
// racing with the same token would leave one of them signed out.
let refreshing: Promise<string> | null = null

async function refresh(refreshToken: string): Promise<string> {
	try {
		const response = await tokenRequest({
			grant_type: "refresh_token",
			refresh_token: refreshToken,
			client_id: CLIENT_ID,
		})
		return await store(response, refreshToken)
	} catch (error) {
		// A refused refresh means the sign-in has ended (revoked, or unused for
		// 30 days). Forget it so the next launch asks again, cleanly.
		if (error instanceof SignedOutError) {
			await signOut()
		}
		throw error
	}
}

/**
 * A valid access token: the stored one, refreshed when it has expired. With
 * `interactive`, a missing sign-in opens the authorization view; without,
 * it throws {@link SignedOutError} for the caller to show a "Sign in" action.
 */
export async function accessToken({
	interactive,
}: {
	interactive: boolean
}): Promise<string> {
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
