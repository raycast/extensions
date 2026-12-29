import { LocalStorage, OAuth } from "@raycast/api";
import { Effect, Fiber, Result, Semaphore } from "effect";
import type { OAuthSignOutResult, TokenProvider } from "teak-sdk";
import {
  makeOAuthSession,
  type OAuthCredentials,
  OAuthForeignFailure,
  type OAuthSessionEffects,
  TeakApiError,
} from "teak-sdk/effect";
import { RaycastApiError } from "./apiErrors";
import { getApiBaseUrl } from "./constants";

/**
 * Raycast's sign-in is teak-sdk's OAuth session: the SDK refreshes, rotates
 * and disconnects, and Raycast keeps the credentials in its encrypted
 * LocalStorage and opens the browser through its own PKCE client.
 */

const browser = new OAuth.PKCEClient({
  redirectMethod: OAuth.RedirectMethod.Web,
  providerName: "Teak",
  providerIcon: "icon.png",
  description: "Connect your Teak account to save and search cards.",
});

const credentialsKey = () => `teak.oauth.credentials:${getApiBaseUrl()}`;

// Raycast 1.0 kept tokens in a PKCE client per sign-in server, listed under
// this prefix. They move to the SDK's shape on first read, so an update
// doesn't sign anyone out.
const legacyPrefix = () =>
  `teak.oauth.provider:${encodeURIComponent(`${getApiBaseUrl()}/v1`)}:`;

interface LegacyConnection {
  clientId: string;
  issuer: string;
  providerId: string;
}

const parseLegacy = (value: unknown): LegacyConnection | null => {
  const parsed = Result.try(() => JSON.parse(String(value)) as unknown);
  if (
    Result.isFailure(parsed) ||
    !parsed.success ||
    typeof parsed.success !== "object"
  ) {
    return null;
  }
  const raw = parsed.success as Record<string, unknown>;
  const { clientId, issuer, providerId } = raw;
  return typeof clientId === "string" &&
    typeof issuer === "string" &&
    typeof providerId === "string" &&
    providerId.startsWith("teak:")
    ? { clientId, issuer, providerId }
    : null;
};

const legacyClient = (providerId: string) =>
  new OAuth.PKCEClient({
    redirectMethod: OAuth.RedirectMethod.Web,
    providerName: "Teak",
    providerId,
  });

// Raycast's storage, as Effects. A failure there is the error Raycast threw.
const storage = <A>(work: () => Promise<A>) =>
  Effect.tryPromise({ try: work, catch: (error) => error });

const moveLegacyCredentials = Effect.gen(function* () {
  const entries = Object.entries(
    yield* storage(() => LocalStorage.allItems()),
  ).filter(([key]) => key.startsWith(legacyPrefix()));
  let moved: OAuthCredentials | null = null;
  for (const [key, value] of entries) {
    const connection = parseLegacy(value);
    if (connection) {
      const client = legacyClient(connection.providerId);
      const tokens = yield* storage(() => client.getTokens());
      if (!moved && tokens?.refreshToken) {
        moved = {
          accessToken: tokens.accessToken,
          refreshToken: tokens.refreshToken,
          expiresAt: tokens.expiresIn
            ? tokens.updatedAt.getTime() + tokens.expiresIn * 1000
            : 0,
          origin: getApiBaseUrl(),
          issuer: connection.issuer,
          clientId: connection.clientId,
        };
      }
      yield* storage(() => client.removeTokens());
    }
    yield* storage(() => LocalStorage.removeItem(key));
  }
  if (moved) {
    const saved = JSON.stringify(moved);
    yield* storage(() => LocalStorage.setItem(credentialsKey(), saved));
  }
  return moved;
});

const readCredentials = Effect.gen(function* () {
  const saved = yield* storage(() =>
    LocalStorage.getItem<string>(credentialsKey()),
  );
  if (!saved) {
    return yield* moveLegacyCredentials;
  }
  const credentials = Result.try(() => JSON.parse(saved) as OAuthCredentials);
  if (Result.isSuccess(credentials)) {
    return credentials.success;
  }
  yield* storage(() => LocalStorage.removeItem(credentialsKey()));
  return null;
});

const writeCredentials = (credentials: OAuthCredentials | null) =>
  credentials
    ? storage(() =>
        LocalStorage.setItem(credentialsKey(), JSON.stringify(credentials)),
      )
    : storage(() => LocalStorage.removeItem(credentialsKey()));

// Credential work runs one at a time: a refresh rotates the refresh token.
const credentialLock = Semaphore.makeUnsafe(1);

let session: OAuthSessionEffects | undefined;
const teakSession = (): OAuthSessionEffects => {
  session ??= makeOAuthSession({
    apiUrl: getApiBaseUrl(),
    surface: "raycast",
    lock: (work) =>
      Effect.runPromise(credentialLock.withPermit(Effect.promise(work))),
    store: {
      read: () => Effect.runPromise(readCredentials),
      write: (credentials) =>
        Effect.runPromise(Effect.asVoid(writeCredentials(credentials))),
    },
  });
  return session;
};

const unwrapped = (error: unknown) =>
  error instanceof OAuthForeignFailure ? error.cause : error;

export const asTeakError = (error: unknown): Error => {
  const cause = unwrapped(error);
  return cause instanceof RaycastApiError ||
    (cause instanceof TeakApiError && cause.kind !== "network")
    ? cause
    : new RaycastApiError("NETWORK_ERROR");
};

/** The session's saved access token, or null; failures in Raycast's terms. */
const savedToken = (rejectedToken?: string) =>
  Effect.mapError(
    Effect.suspend(() =>
      teakSession().accessToken(rejectedToken ? { rejectedToken } : {}),
    ),
    asTeakError,
  );

const browserSignIn = Effect.gen(function* () {
  // Another command may have signed in meanwhile.
  if (yield* savedToken()) {
    return;
  }
  const { redirectURI } = yield* storage(() =>
    browser.authorizationRequest({
      endpoint: getApiBaseUrl(),
      clientId: "teak-raycast",
      scope: "",
    }),
  );
  yield* teakSession().signIn({
    redirectUri: redirectURI,
    // Raycast's redirect page hands back only the code; the state is the
    // one this request sent, which Raycast matched to it.
    authorize: (url) =>
      Effect.runPromise(
        Effect.map(
          storage(() => browser.authorize({ url: url.href })),
          ({ authorizationCode }) => {
            const redirect = new URL(redirectURI);
            redirect.searchParams.set("code", authorizationCode);
            redirect.searchParams.set(
              "state",
              url.searchParams.get("state") ?? "",
            );
            return redirect;
          },
        ),
      ),
  });
}).pipe(Effect.mapError(asTeakError));

let signingIn: Fiber.Fiber<void, Error> | undefined;

export const signInTeak: Effect.Effect<void, Error> = Effect.suspend(() => {
  if (!signingIn) {
    const work = Effect.runFork(browserSignIn);
    signingIn = work;
    work.addObserver(() => {
      if (signingIn === work) {
        signingIn = undefined;
      }
    });
  }
  return Fiber.join(signingIn);
});

export type AuthMode = "interactive" | "silent";

/**
 * The token for an API call. `interactive` opens the browser when there is
 * no usable sign-in; `silent` (no-view commands) reports SIGN_IN_REQUIRED.
 */
const tokenOrSignIn = (mode: AuthMode, token: string | null) => {
  if (token) {
    return Effect.succeed(token);
  }
  const required = Effect.fail(new RaycastApiError("SIGN_IN_REQUIRED", 401));
  return mode === "silent"
    ? required
    : signInTeak.pipe(
        // Through the session, so a 401 for this token refreshes it.
        Effect.andThen(savedToken()),
        Effect.flatMap((signedIn) =>
          signedIn ? Effect.succeed(signedIn) : required,
        ),
      );
};

export const teakTokenProvider = (mode: AuthMode): TokenProvider => ({
  getAccessToken: () =>
    Effect.runPromise(
      Effect.flatMap(savedToken(), (token) => tokenOrSignIn(mode, token)),
    ),
  onUnauthorized: (rejectedToken) =>
    Effect.runPromise(
      Effect.flatMap(savedToken(rejectedToken), (token) =>
        mode === "silent" ? Effect.succeed(token) : tokenOrSignIn(mode, token),
      ),
    ),
});

export const teakAccessToken: Effect.Effect<string | null, Error> =
  savedToken();

export type SignOutResult = OAuthSignOutResult;

export const signOutTeak: Effect.Effect<SignOutResult, unknown> =
  Effect.suspend(() => teakSession().signOut).pipe(Effect.mapError(unwrapped));
