import { Cache, OAuth } from "@raycast/api"
import { OAuthService } from "@raycast/utils"
import { createApi } from "highseat/api"
import { createHash } from "node:crypto"

type Method = "get" | "post" | "patch" | "delete"
type Call = (path: string, options: object) => Promise<unknown>
type FetchInput = Parameters<typeof fetch>[0]

export const APP_URL = "https://app.highseat.com"

/** Where Live Visitors keeps the site list its background refreshes read. */
export const LIVE_SITES_KEY = "live-overviews"
export const cache = new Cache()

const client = new OAuth.PKCEClient({
  redirectMethod: OAuth.RedirectMethod.Web,
  providerName: "Highseat",
  providerIcon: "icon.png",
  description: "Connect your Highseat account",
})

const CLIENT_ID = "https://api.highseat.com/.well-known/oauth-client-metadata/raycast.json"
const TOKEN_URL = `${APP_URL}/api/auth/oauth2/token`

let refreshing: Promise<void> | undefined

/**
 * Refreshes an expired token before `OAuthService` sees it. `OAuthService` signs the person out
 * after any failed refresh, so a server error or a network blip while the Mac wakes would ask
 * them to connect again. Here only `invalid_grant`, a login the server refused, reaches it.
 */
async function refreshExpiredTokens() {
  const tokens = await client.getTokens()
  if (!tokens?.refreshToken || !tokens.isExpired()) return

  const response = await fetch(TOKEN_URL, {
    method: "POST",
    body: new URLSearchParams({
      client_id: CLIENT_ID,
      refresh_token: tokens.refreshToken,
      grant_type: "refresh_token",
    }),
  })
  const body = (await response.json().catch(() => ({}))) as OAuth.TokenResponse & { error?: string }

  if (response.ok) return client.setTokens(body)
  if (body.error === "invalid_grant") return

  throw new Error(`Highseat could not refresh the connection (${response.status}). Try again in a moment.`)
}

class HighseatOAuthService extends OAuthService {
  async authorize() {
    refreshing ??= refreshExpiredTokens().finally(() => (refreshing = undefined))
    await refreshing
    return super.authorize()
  }
}

export const highseat = new HighseatOAuthService({
  client,
  clientId: CLIENT_ID,
  scope: "read offline_access",
  authorizeUrl: `${APP_URL}/api/auth/oauth2/authorize`,
  tokenUrl: TOKEN_URL,
  bodyEncoding: "url-encoded",
})

/** The API runs five calls at once per workspace, so this leaves room for the dashboard and the menu bar. */
const MAX_RUNNING_CALLS = 3

/** A refusal for too many calls at once asks for a short wait. One for the hourly budget does not. */
const MAX_RETRY_SECONDS = 5
const MAX_RETRIES = 3

const waiting: (() => void)[] = []
let running = 0

async function acquireSlot() {
  while (running >= MAX_RUNNING_CALLS) await new Promise<void>(resolve => waiting.push(resolve))
  running += 1
}

function releaseSlot() {
  running -= 1
  waiting.shift()?.()
}

/** A refused call never ran, so sending it again is safe for a write too. */
async function fetchWithRetry(input: FetchInput, init?: RequestInit, retries = MAX_RETRIES) {
  const response = await fetch(input, init)
  const seconds = Number(response.headers.get("Retry-After"))
  if (response.status !== 429 || retries === 0 || !seconds || seconds > MAX_RETRY_SECONDS) return response

  await new Promise(resolve => setTimeout(resolve, seconds * 1000))
  return fetchWithRetry(input, init, retries - 1)
}

async function queuedFetch(input: FetchInput, init?: RequestInit) {
  await acquireSlot()
  try {
    return await fetchWithRetry(input, init)
  } finally {
    releaseSlot()
  }
}

export const api = createApi({ token: () => highseat.authorize(), fetch: queuedFetch })

/**
 * A call whose route or body is only known at run time, as an AI tool's is. The API validates every
 * argument, so a wrong one comes back as its own error for the model to read. A model can repeat a
 * save, so a create is keyed by its content, and the API answers a repeat within a day with the
 * first row.
 */
export function request(method: Method, path: string, options: object) {
  const content = JSON.stringify([path, options])
  const idempotencyKey = method === "post" ? createHash("sha256").update(content).digest("hex") : undefined
  return (api[method] as unknown as Call)(path, { ...options, idempotencyKey })
}

/** Whether a person has connected, without starting a sign-in. */
export async function isConnected() {
  return Boolean(await client.getTokens())
}

/**
 * Whether a call can run without a sign-in: stored tokens that are current, or that refresh. A
 * refresh the server refuses leaves them expired, and then only a sign-in helps, which a widget
 * may start only from an action.
 */
export async function hasUsableConnection() {
  if (!(await client.getTokens())) return false

  refreshing ??= refreshExpiredTokens().finally(() => (refreshing = undefined))
  await refreshing

  const tokens = await client.getTokens()
  return Boolean(tokens && !tokens.isExpired())
}

/** Forgets the connection, so the next call opens the picker again. */
export async function disconnect() {
  await client.removeTokens()
  cache.remove(LIVE_SITES_KEY)
}
