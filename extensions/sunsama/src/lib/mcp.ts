/**
 * MCP transport + OAuth for the official Sunsama MCP server.
 *
 * Auth pattern (the one that works in Raycast): the MCP SDK's auth machinery
 * drives discovery, Dynamic Client Registration, PKCE, resource binding, and
 * token refresh via an OAuthClientProvider; only the browser hop is delegated
 * to Raycast's OAuth.PKCEClient (`authorize({ url })`). Raycast requires a
 * `state` param in the authorize URL, hence `state()`.
 */
import { randomUUID } from "node:crypto";
import { environment, LaunchType, LocalStorage, OAuth } from "@raycast/api";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InvalidGrantError } from "@modelcontextprotocol/sdk/server/auth/errors.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { UnauthorizedError } from "@modelcontextprotocol/sdk/client/auth.js";
import type { OAuthClientProvider } from "@modelcontextprotocol/sdk/client/auth.js";
import type {
  OAuthClientInformationMixed,
  OAuthClientMetadata,
  OAuthTokens,
} from "@modelcontextprotocol/sdk/shared/auth.js";
import { clearAccountData } from "./account-data";
import { AuthRequiredError, RateLimitError } from "./errors";
import { shareRefresh } from "./share-refresh";

const MCP_URL = "https://api.sunsama.com/mcp";
const REDIRECT_URL = "https://raycast.com/redirect?packageName=Extension";
const CLIENT_INFO_KEY = "sunsama-mcp-client-info";
const TOKEN_ISSUER_KEY = "sunsama-mcp-token-issuer";
const SIGN_OUT_KEY = "sunsama-mcp-sign-out";
/** Set when a sign-in stopped working, as opposed to the user ending it. */
const EXPIRED_KEY = "sunsama-mcp-expired";

const oauthClient = new OAuth.PKCEClient({
  redirectMethod: OAuth.RedirectMethod.Web,
  providerName: "Sunsama",
  providerIcon: "extension-icon.png",
  providerId: "sunsama",
  description: "Connect your Sunsama account to Raycast.",
});

/**
 * Whether this run may open the browser to sign in. Widgets always launch in
 * the background, where Raycast only allows it from an explicit action — see
 * `signIn`.
 */
let mayPrompt = environment.launchType !== LaunchType.Background;

/**
 * Raycast stops a widget's refresh or action after 30 seconds, but the MCP SDK
 * waits 60 for each request. At worst an action connects, makes its change, and
 * reloads, so these add up to 28. Elsewhere the SDK's default stands.
 */
const CONNECT_LIMIT = 8_000;
const REQUEST_LIMIT = 10_000;

/** Give up on `work` after `limit` ms when running in the background. */
async function withLimit<T>(limit: number, work: Promise<T>): Promise<T> {
  if (mayPrompt) return work;
  let timer: NodeJS.Timeout | undefined;
  const expired = new Promise<never>((_, reject) => {
    timer = setTimeout(
      () =>
        reject(
          new Error(
            "Sunsama took too long to answer. A change may still have gone through.",
          ),
        ),
      limit,
    );
  });
  try {
    return await Promise.race([work, expired]);
  } finally {
    clearTimeout(timer);
  }
}

const refreshes = shareRefresh(fetch);

/**
 * Identifies the latest sign-out. It is stored because commands and widgets run
 * as separate processes: work that began before a sign-out in any of them sees
 * a different value afterward, and must not keep what it fetched.
 */
function lastSignOut(): Promise<string | undefined> {
  return LocalStorage.getItem<string>(SIGN_OUT_KEY);
}

/** Read account data, discarding it if the user signed out meanwhile. */
export async function readSignedIn<T>(read: () => Promise<T>): Promise<T> {
  const signOutBefore = await lastSignOut();
  const result = await read();
  if ((await lastSignOut()) !== signOutBefore) throw new AuthRequiredError();
  return result;
}

class RaycastOAuthProvider implements OAuthClientProvider {
  /** Resolves with the authorization code once the user finishes the browser hop. */
  private authCode: Promise<string> | null = null;
  /**
   * One interactive sign-in per command run. Without this the SDK re-enters
   * authorization on the retry connect and the user gets a second browser hop
   * for a flow they already completed.
   */
  private prompted = false;
  /**
   * The registration and verifier this sign-in started with. Kept here rather
   * than read back from storage, because a widget refreshing in its own process
   * could replace them while the user is still in the browser.
   */
  private client: OAuthClientInformationMixed | undefined;
  private verifier: string | undefined;

  /** `signOutBefore` is the latest sign-out when this connection began. */
  constructor(private readonly signOutBefore: string | undefined) {}

  /** Whether the user has signed out since, which ends this connection. */
  private async isSignedOut(): Promise<boolean> {
    return (await lastSignOut()) !== this.signOutBefore;
  }

  get redirectUrl(): string {
    return REDIRECT_URL;
  }

  get clientMetadata(): OAuthClientMetadata {
    return {
      client_name: "Raycast Sunsama",
      redirect_uris: [REDIRECT_URL],
      grant_types: ["authorization_code", "refresh_token"],
      response_types: ["code"],
      token_endpoint_auth_method: "none",
      scope: "read execute offline_access",
    };
  }

  state(): string {
    // Raycast rejects authorize URLs without a state param.
    // Imported from node:crypto: the global `crypto` is missing on some
    // Raycast Node runtimes (raycast/extensions#32899).
    return randomUUID();
  }

  async clientInformation(): Promise<OAuthClientInformationMixed | undefined> {
    if (this.client) return this.client;
    const raw = await LocalStorage.getItem<string>(CLIENT_INFO_KEY);
    if (raw) this.client = JSON.parse(raw) as OAuthClientInformationMixed;
    return this.client;
  }

  async saveClientInformation(
    info: OAuthClientInformationMixed,
  ): Promise<void> {
    this.client = info;
    await LocalStorage.setItem(CLIENT_INFO_KEY, JSON.stringify(info));
  }

  async tokens(): Promise<OAuthTokens | undefined> {
    // Any stored tokens belong to a later sign-in, so leave them alone.
    if (await this.isSignedOut()) return undefined;
    const set = await oauthClient.getTokens();
    if (!set?.accessToken) return undefined;
    return {
      access_token: set.accessToken,
      token_type: "Bearer",
      refresh_token: set.refreshToken,
      scope: set.scope,
      // Which server issued them, so the SDK never sends them to another one.
      issuer: await LocalStorage.getItem<string>(TOKEN_ISSUER_KEY),
    };
  }

  async saveTokens(tokens: OAuthTokens): Promise<void> {
    // A refresh that was under way during a sign-out must not undo it.
    if (await this.isSignedOut()) throw new AuthRequiredError();
    // Logging out from Raycast's settings only removes the tokens. Without a
    // sign-in here (which sets the verifier), there must be some to replace.
    if (!this.verifier && !(await oauthClient.getTokens())?.accessToken) {
      throw new AuthRequiredError();
    }
    // Tokens only refresh under the registration they were issued to, so store
    // the two together in case another process has registered since.
    if (this.client) await this.saveClientInformation(this.client);
    // Raycast's token set has no place for the issuer.
    if (tokens.issuer) {
      await LocalStorage.setItem(TOKEN_ISSUER_KEY, tokens.issuer);
    }
    await oauthClient.setTokens({
      accessToken: tokens.access_token,
      refreshToken: tokens.refresh_token,
      expiresIn: tokens.expires_in,
      scope: tokens.scope,
    });
    this.verifier = undefined;
    await LocalStorage.removeItem(EXPIRED_KEY);
    // The sign-out may have landed between the check and the write.
    if (await this.isSignedOut()) {
      await oauthClient.removeTokens();
      throw new AuthRequiredError();
    }
  }

  async redirectToAuthorization(authorizationUrl: URL): Promise<void> {
    if (await this.isSignedOut()) throw new AuthRequiredError();
    if (!mayPrompt) {
      // The SDK also ends up here when a refresh fails for a passing reason,
      // such as no connection. A refused sign-in has had its tokens removed.
      if ((await oauthClient.getTokens())?.refreshToken) {
        throw new Error("Couldn't reach Sunsama. Try again in a moment.");
      }
      throw new AuthRequiredError();
    }
    if (this.prompted) throw new AuthRequiredError();
    this.prompted = true;

    // Rebuild the SDK's authorize URL as a native Raycast authorization
    // request — passing a pre-built URL to `authorize({ url })` fails with
    // "No OAuth session found", because Raycast only registers a session for
    // requests it created itself. Raycast generates its own PKCE pair and
    // state; carry over every non-standard param the SDK added (notably the
    // `resource` binding, which the token exchange depends on).
    const params = authorizationUrl.searchParams;
    const standard = new Set([
      "response_type",
      "client_id",
      "redirect_uri",
      "scope",
      "state",
      "code_challenge",
      "code_challenge_method",
    ]);
    const extraParameters: Record<string, string> = {};
    for (const [key, value] of params) {
      if (!standard.has(key)) extraParameters[key] = value;
    }
    const request = await oauthClient.authorizationRequest({
      endpoint: `${authorizationUrl.origin}${authorizationUrl.pathname}`,
      clientId: params.get("client_id") ?? "",
      scope: params.get("scope") ?? "read execute offline_access",
      extraParameters,
    });
    // The token exchange must use Raycast's verifier, not the one the SDK
    // generated for the URL we discarded.
    this.saveCodeVerifier(request.codeVerifier);
    // Kick off the browser hop. The code is consumed via takeAuthCode() after
    // the transport surfaces UnauthorizedError; the rejection is handled there,
    // so swallow it here only to avoid an unhandled rejection warning.
    this.authCode = oauthClient
      .authorize(request)
      .then((r) => r.authorizationCode);
    await this.authCode.catch(() => undefined);
  }

  takeAuthCode(): Promise<string> | null {
    const code = this.authCode;
    this.authCode = null;
    return code;
  }

  saveCodeVerifier(codeVerifier: string): void {
    this.verifier = codeVerifier;
  }

  codeVerifier(): string {
    if (!this.verifier) throw new AuthRequiredError();
    return this.verifier;
  }

  /** Whether another process has stored newer tokens, or is about to. */
  private async wasRefreshedElsewhere(): Promise<boolean> {
    for (let attempt = 0; attempt < 4; attempt++) {
      if (attempt > 0) await new Promise((r) => setTimeout(r, 250));
      const stored = (await oauthClient.getTokens())?.refreshToken;
      if (stored && stored !== refreshes.refusedToken()) return true;
    }
    return false;
  }

  async invalidateCredentials(
    scope: "all" | "client" | "tokens" | "verifier",
  ): Promise<void> {
    // Already removed; what is stored now belongs to a later sign-in.
    if (await this.isSignedOut()) return;
    // Widgets and commands run as separate processes on the same tokens. When
    // two refresh at once the slower one is refused, but the faster one has
    // stored a good set: keep it, and the SDK's retry picks it up.
    if (scope === "tokens" && (await this.wasRefreshedElsewhere())) return;
    if (scope === "all" || scope === "tokens") {
      await LocalStorage.setItem(EXPIRED_KEY, "true");
      await oauthClient.removeTokens();
    }
    if (scope === "all" || scope === "client") {
      this.client = undefined;
      await LocalStorage.removeItem(CLIENT_INFO_KEY);
    }
    if (scope === "all" || scope === "verifier") this.verifier = undefined;
  }
}

let clientPromise: Promise<Client> | null = null;
/** The client `clientPromise` resolved to. */
let currentClient: Client | undefined;

/**
 * Remove the last account's data when nobody is signed in, since whoever signs
 * in next may be someone else. This is what catches a logout from Raycast's
 * settings, which leaves everything but the tokens behind. Returns whether
 * someone is signed in.
 */
export async function clearIfSignedOut(): Promise<boolean> {
  if ((await oauthClient.getTokens())?.accessToken) return true;
  const expired = await LocalStorage.getItem<string>(EXPIRED_KEY);
  await clearAccountData(Boolean(expired));
  return false;
}

async function connect(): Promise<Client> {
  // Signed out with no way to ask: stop before the SDK registers a client or
  // starts a sign-in that can't finish.
  if (!(await clearIfSignedOut()) && !mayPrompt) throw new AuthRequiredError();
  const provider = new RaycastOAuthProvider(await lastSignOut());
  // First attempt uses stored tokens (refreshing if needed); on Unauthorized
  // the SDK has already sent the user through the browser via the provider, so
  // finish the code exchange and connect once more.
  for (let attempt = 0; ; attempt++) {
    const client = new Client({ name: "raycast-sunsama", version: "1.0.0" });
    const transport = new StreamableHTTPClientTransport(new URL(MCP_URL), {
      authProvider: provider,
      fetch: refreshes.fetch,
    });
    try {
      await client.connect(transport);
      currentClient = client;
      return client;
    } catch (error) {
      const pending = provider.takeAuthCode();
      // Any error counts: the SDK gives up on the request after a minute, which
      // signing in can easily take, while the user is still in the browser.
      if (pending && attempt === 0) {
        // The user just completed (or dismissed) the browser hop. A dismissal
        // rejects `pending`, which means sign-in didn't happen — surface that
        // as an auth error rather than the raw Raycast rejection.
        let code: string;
        try {
          code = await pending;
        } catch {
          throw new AuthRequiredError();
        }
        await transport.finishAuth(code);
        continue;
      }
      if (error instanceof UnauthorizedError) throw new AuthRequiredError();
      throw error;
    }
  }
}

async function getClient(): Promise<Client> {
  if (!clientPromise) {
    clientPromise = withLimit(CONNECT_LIMIT, connect()).catch((error) => {
      clientPromise = null; // don't cache a failed connection
      throw error;
    });
  }
  return clientPromise;
}

/**
 * Open the connection ahead of the first tool call.
 *
 * Connecting means an MCP initialize round trip, plus a token refresh when the
 * stored one has expired — paid by whichever call goes first. A command that
 * sits idle while the user fills in a form pays it on submit, where it's felt;
 * calling this on mount moves it to where it isn't. Failures are swallowed:
 * `getClient` drops the cached promise, so the real call retries and reports.
 */
export function warmUp(): void {
  void getClient().catch(() => undefined);
}

function mapError(error: unknown): never {
  const text = error instanceof Error ? error.message : String(error);
  if (
    error instanceof AuthRequiredError ||
    error instanceof UnauthorizedError ||
    /401|unauthorized/i.test(text)
  ) {
    // Reconnect next time, since this connection has used up its one prompt.
    clientPromise = null;
    throw new AuthRequiredError();
  }
  if (/429|too many requests/i.test(text)) throw new RateLimitError();
  throw error;
}

/**
 * Parse a server payload as JSON. The MCP server answers in JSON, but an
 * unexpected plain-text reply would otherwise surface as a bare SyntaxError
 * with no hint of where it came from.
 */
function parseJson<T>(text: string, source: string): T {
  try {
    return JSON.parse(text) as T;
  } catch {
    const preview = text.trim().slice(0, 200);
    throw new Error(
      preview
        ? `Unexpected response from Sunsama (${source}): ${preview}`
        : `Empty response from Sunsama (${source})`,
    );
  }
}

/** Call an MCP tool; returns the text content (usually JSON) of the result. */
export async function callTool(
  name: string,
  args: Record<string, unknown> = {},
): Promise<string> {
  const client = await getClient();
  let result;
  try {
    result = await withLimit(
      REQUEST_LIMIT,
      client.callTool({ name, arguments: args }),
    );
  } catch (error) {
    mapError(error);
  }
  const content = Array.isArray(result.content)
    ? (result.content as Array<{ type: string; text?: string }>)
    : [];
  const text = content
    .filter((c) => c.type === "text")
    .map((c) => c.text ?? "")
    .join("\n");
  // A tool-level failure comes back as a normal result with isError set, not
  // as a thrown transport error — so it has to be checked explicitly.
  if (result.isError) throw new Error(text || `${name} failed`);
  return text;
}

/** Read through an MCP tool and parse its JSON result. */
export async function callToolJson<T>(
  name: string,
  args: Record<string, unknown> = {},
): Promise<T> {
  return parseJson<T>(await readSignedIn(() => callTool(name, args)), name);
}

/**
 * Whether a request lost out to another one renewing the sign-in. The SDK
 * allows one renewal at a time per connection, so a request turned away just
 * after it fails even though the new sign-in is fine.
 */
function missedRenewal(error: unknown): boolean {
  return (
    error instanceof InvalidGrantError ||
    (error instanceof Error &&
      error.message.includes("401 after successful authentication"))
  );
}

/** Read a resource, once more on a new connection after a missed renewal. */
async function readWithRetry(client: Client, uri: string) {
  try {
    return await client.readResource({ uri });
  } catch (error) {
    if (!missedRenewal(error)) throw error;
    // Reading again is safe. The first request here drops the connection, and
    // the others share its replacement.
    if (currentClient === client) {
      currentClient = undefined;
      clientPromise = null;
    }
    return (await getClient()).readResource({ uri });
  }
}

/** Read an MCP resource and parse its JSON content. */
export async function readResourceJson<T>(uri: string): Promise<T> {
  return parseJson<T>(await readSignedIn(() => readResourceText(uri)), uri);
}

async function readResourceText(uri: string): Promise<string> {
  const client = await getClient();
  let result;
  try {
    // One limit for both tries, so a retry can't outlast a widget's run.
    result = await withLimit(REQUEST_LIMIT, readWithRetry(client, uri));
  } catch (error) {
    mapError(error);
  }
  return (result.contents ?? [])
    .map((c) => ("text" in c ? String(c.text) : ""))
    .join("\n");
}

/** Sign in from an explicit widget action; widgets can't prompt by themselves. */
export async function signIn(): Promise<void> {
  mayPrompt = true;
  clientPromise = null;
  try {
    await getClient();
  } finally {
    mayPrompt = environment.launchType !== LaunchType.Background;
  }
}

/** Drop everything stored for the account and end every open connection. */
export async function signOut(): Promise<void> {
  clientPromise = null;
  // First, so a refresh finishing during the removal below sees it.
  await LocalStorage.setItem(SIGN_OUT_KEY, randomUUID());
  await oauthClient.removeTokens();
  await LocalStorage.removeItem(CLIENT_INFO_KEY);
  await LocalStorage.removeItem(TOKEN_ISSUER_KEY);
  await LocalStorage.removeItem(EXPIRED_KEY);
  await clearAccountData();
}
