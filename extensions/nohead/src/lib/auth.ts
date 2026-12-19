// Sign-in is a connection (OAuth 2.1 with PKCE): the person approves the
// projects Raycast may reach, in Nohead's web app. Raycast identifies itself
// by its own Client ID Metadata Document, which Nohead accepts like any
// other app's. The token requests are this extension's own, so they can
// name the API as their `resource` (RFC 8707), which Nohead requires.
import { Cache, OAuth } from "@raycast/api"
import { allows, permits, roleAllows, type Change } from "./permissions"
import { API, CLIENT } from "./api"
import { providerId } from "./urls"

const SCOPES = ["records:read", "schema:read", "assets:read", "search:read", "records:write", "assets:write"]

// Refreshed when it expires within this long.
const MARGIN_MS = 60_000

let pkce: OAuth.PKCEClient<OAuth.RedirectMethod.ClientIdMetadataDocument> | undefined

// The tokens are kept per API, so a local API's never go to Nohead's. One
// client: the tokens are stored with the client ID its authorization
// request set, which Raycast's revocation sends.
function client() {
  return (pkce ??= new OAuth.PKCEClient({
    redirectMethod: OAuth.RedirectMethod.ClientIdMetadataDocument,
    providerName: "Nohead",
    // The mark alone, as the overlay sets it in a circle.
    providerIcon: "sign-in.png",
    providerId: providerId(API),
    description: "Choose the Nohead projects Raycast may use.",
    // Raycast revokes the connection on signOut, and when the person logs
    // out in the extension's settings.
    revocationEndpoint: `${API}/oauth/revoke`,
  }))
}

// The scopes the person granted, and what their role allows in each
// organization, kept apart from the tokens so screens can read them at once
// (Raycast's cache answers synchronously).
const cache = new Cache()
const scopesKey = () => `scopes:${providerId(API)}`
const rolesKey = () => `roles:${providerId(API)}`

/**
 * Whether a change in a project will succeed: the consent page lets the
 * person allow reading only, and their role may allow no more.
 */
export function may(change: Change, project: { organization_id: string }): boolean {
  return permits(change, cache.get(scopesKey()), roleIn(project))
}

/**
 * Whether the person's role lets them do something in Nohead's own editor,
 * where Raycast's sign-in doesn't limit them.
 */
export function mayInNohead(permission: string, project: { organization_id: string }): boolean {
  return roleAllows(roleIn(project), permission)
}

/** The permissions of the person's role in a project's organization. */
function roleIn(project: { organization_id: string }): string[] | undefined {
  const roles = JSON.parse(cache.get(rolesKey()) ?? "{}") as Record<string, string[]>
  return roles[project.organization_id]
}

/** Whether the sign-in allowed a scope, whatever the person's role. */
export function signInAllows(scope: string): boolean {
  return allows(cache.get(scopesKey()), scope)
}

/** Keeps what the person's role allows in each organization, for `may`. */
export function rememberRoles(organizations: { id: string; permissions: string[] }[]) {
  cache.set(rolesKey(), JSON.stringify(Object.fromEntries(organizations.map((o) => [o.id, o.permissions]))))
}

interface TokenResponse {
  access_token: string
  refresh_token?: string
  expires_in?: number
  scope?: string
}

/** Nohead refused the sign-in itself, as opposed to failing to answer. */
class SignInError extends Error {}

const SIGNED_OUT = "Signed out of Nohead: open the command again to sign in."

async function tokenRequest(params: Record<string, string>): Promise<TokenResponse> {
  const response = await fetch(`${API}/oauth/token`, {
    method: "POST",
    headers: { "Nohead-Client": CLIENT },
    body: new URLSearchParams({ ...params, resource: API }),
    signal: AbortSignal.timeout(30_000),
  })
  const body = (await response.json().catch(() => null)) as
    (TokenResponse & { error?: string; error_description?: string }) | null
  if (!response.ok || !body?.access_token) {
    // A revoked or used-up grant ends the connection, which the next
    // command opens again: say that, not the OAuth server's wording.
    const message =
      body?.error === "invalid_grant"
        ? SIGNED_OUT
        : (body?.error_description ?? `Nohead refused the sign-in (${response.status})`)
    // An OAuth error (a revoked or used-up grant) ends the connection; an
    // outage or a deploy answers otherwise, and is worth trying again.
    const refused = (response.status === 400 || response.status === 401) && typeof body?.error === "string"
    throw refused ? new SignInError(message) : new Error(message)
  }
  await client().setTokens(body)
  if (body.scope) cache.set(scopesKey(), body.scope)
  return body
}

/** Signs in, through the browser, when there's no connection yet. */
export async function authorize(): Promise<string> {
  const saved = await client().getTokens()
  if (saved?.accessToken) {
    try {
      return await accessToken()
    } catch (error) {
      // Refused, and the tokens are gone: sign in again below.
      if (!(error instanceof SignInError)) throw error
    }
  }
  const oauth = client()
  const request = await oauth.authorizationRequest({
    endpoint: `${API}/oauth/authorize`,
    scope: SCOPES.join(" "),
    extraParameters: { resource: API },
  })
  const { authorizationCode } = await oauth.authorize(request)
  const tokens = await tokenRequest({
    grant_type: "authorization_code",
    code: authorizationCode,
    redirect_uri: request.redirectURI,
    client_id: request.clientId,
    code_verifier: request.codeVerifier,
  })
  return tokens.access_token
}

let refreshing: Promise<string> | undefined

/**
 * The connection's access token, refreshed when it's about to expire: once
 * at a time, as a refresh token works only until its answer is used.
 */
export async function accessToken(): Promise<string> {
  const saved = await client().getTokens()
  if (!saved?.accessToken) throw new SignInError("Not signed in to Nohead")
  if (!expiring(saved)) return saved.accessToken
  const { refreshToken } = saved
  if (!refreshToken) {
    if (!expiring(saved, 0)) return saved.accessToken
    // Nothing to renew it with: the next command signs in again.
    await client().removeTokens()
    throw new SignInError("The Nohead sign-in expired")
  }
  refreshing ??= tokenRequest({
    grant_type: "refresh_token",
    refresh_token: refreshToken,
    client_id: OAuth.clientIdMetadataDocument,
  })
    .then((tokens) => tokens.access_token)
    .catch(async (error: unknown) => {
      // Revoked, or unused too long: the next command signs in again.
      if (error instanceof SignInError) await client().removeTokens()
      throw error
    })
    .finally(() => (refreshing = undefined))
  return refreshing
}

/**
 * `fetch` for the API's requests. A 401 means the token they carried no
 * longer works: the connection was revoked, though the token hadn't
 * expired. Unless a refresh replaced it meanwhile, the tokens go, so the
 * next command signs in again.
 */
export const apiFetch: typeof fetch = async (input, init) => {
  const response = await fetch(input, init)
  if (response.status === 401) {
    const sent = new Headers(init?.headers).get("Authorization")
    const saved = await client().getTokens()
    if (saved?.accessToken && sent === `Bearer ${saved.accessToken}`) await client().removeTokens()
  }
  return response
}

/** Whether a token expires within `margin` milliseconds, or has. */
function expiring(tokens: OAuth.TokenSet, margin = MARGIN_MS): boolean {
  if (!tokens.expiresIn) return false
  const expiresAt = tokens.updatedAt.getTime() + tokens.expiresIn * 1000
  return expiresAt - Date.now() < margin
}

/**
 * Ends the connection, Raycast revoking it in the background, and forgets
 * everything loaded with it.
 */
export async function signOut(): Promise<void> {
  await client().removeTokens()
  cache.clear()
}
