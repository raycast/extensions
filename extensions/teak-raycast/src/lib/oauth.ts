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

// Raycast 1.0 kept each sign-in server's tokens in a PKCE client of its own,
// listed under this prefix.
const legacyPrefix = () =>
  `teak.oauth.provider:${encodeURIComponent(`${getApiBaseUrl()}/v1`)}:`;

const legacyClient = (providerId: string) =>
  new OAuth.PKCEClient({
    redirectMethod: OAuth.RedirectMethod.Web,
    providerName: "Teak",
    providerId,
  });

// Raycast's storage, as Effects. A failure there is the error Raycast threw.
const storage = <A>(work: () => Promise<A>) =>
  Effect.tryPromise({ try: work, catch: (error) => error });

const legacyKeys = Effect.map(
  storage(() => LocalStorage.allItems()),
  (items) => Object.keys(items).filter((key) => key.startsWith(legacyPrefix())),
);

const forgetLegacy = Effect.fnUntraced(function* (key: string) {
  const client = legacyClient(key.slice(legacyPrefix().length));
  yield* storage(() => client.removeTokens());
  yield* storage(() => LocalStorage.removeItem(key));
});

/** The Raycast 1.0 sign-in for the server Teak uses now, if there is one. */
const currentLegacy = Effect.gen(function* () {
  const keys = yield* legacyKeys;
  if (keys.length === 0) {
    return null;
  }
  const { clients, issuer } = yield* teakSession().discover();
  const clientId = clients.raycast;
  const providerId = `teak:${getApiBaseUrl()}/v1|${issuer}|${clientId}`;
  const key = `${legacyPrefix()}${providerId}`;
  return keys.includes(key) ? { clientId, issuer, key, providerId } : null;
});

const forgetCurrentLegacy = Effect.flatMap(currentLegacy, (legacy) =>
  legacy ? forgetLegacy(legacy.key) : Effect.void,
);

const writeCredentials = Effect.fnUntraced(function* (
  credentials: OAuthCredentials | null,
) {
  if (credentials) {
    const saved = JSON.stringify(credentials);
    yield* storage(() => LocalStorage.setItem(credentialsKey(), saved));
    // The new sign-in is safe, so a failed clean-up mustn't lose it.
    yield* Effect.ignore(forgetCurrentLegacy);
    return;
  }
  yield* storage(() => LocalStorage.removeItem(credentialsKey()));
  yield* forgetCurrentLegacy;
});

/**
 * Moves the Raycast 1.0 sign-in to the SDK's shape, so an update doesn't
 * sign anyone out. Sign-ins for other servers stay as they are, and so does
 * one without a refresh token: it is used where it lies until it expires.
 */
const legacyCredentials = Effect.gen(function* () {
  const legacy = yield* currentLegacy;
  if (!legacy) {
    return null;
  }
  const { clientId, issuer, providerId } = legacy;
  const client = legacyClient(providerId);
  const tokens = yield* storage(() => client.getTokens());
  if (!tokens) {
    return null;
  }
  const { accessToken, expiresIn, refreshToken, updatedAt } = tokens;
  // Without a stated lifetime, a token that can be refreshed is, and one
  // that can't is trusted for an hour.
  const lifetime = expiresIn ?? (refreshToken ? 0 : 3600);
  const credentials: OAuthCredentials = {
    accessToken,
    refreshToken: refreshToken ?? "",
    expiresAt: updatedAt.getTime() + lifetime * 1000,
    origin: getApiBaseUrl(),
    issuer,
    clientId,
  };
  if (refreshToken) {
    yield* writeCredentials(credentials);
    return credentials;
  }
  return credentials.expiresAt > Date.now() ? credentials : null;
});

const readCredentials: Effect.Effect<OAuthCredentials | null, unknown> =
  Effect.gen(function* () {
    const saved = yield* storage(() =>
      LocalStorage.getItem<string>(credentialsKey()),
    );
    if (!saved) {
      return yield* legacyCredentials;
    }
    const credentials = Result.try(() => JSON.parse(saved) as OAuthCredentials);
    if (Result.isSuccess(credentials)) {
      return credentials.success;
    }
    yield* storage(() => LocalStorage.removeItem(credentialsKey()));
    return null;
  });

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
      write: (credentials) => Effect.runPromise(writeCredentials(credentials)),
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

// The account each access token was used for; undefined for a Raycast 1.0
// sign-in, which didn't keep it.
const tokenOwners = new Map<string, string | undefined>();

// Another command, or a browser sign-in, can change the account while a view
// is open. Views hear of it here, to drop what the last account left.
/** Who is signed in; a 1.0 sign-in doesn't say. */
export interface Account {
  readonly ownerId: string | undefined;
}
let account: Account | undefined;
let switches = 0;
const switchListeners = new Set<() => void>();

/** The account this command last saw, or nothing yet. */
export const currentAccount = () => account;

/** How many times the account has changed since this command opened. */
export const accountSwitches = () => switches;

export const onAccountSwitch = (listener: () => void) => {
  switchListeners.add(listener);
  return () => {
    switchListeners.delete(listener);
  };
};

const noteAccount = (ownerId: string | undefined) => {
  const switched = account !== undefined && account.ownerId !== ownerId;
  account = { ownerId };
  if (switched) {
    switches += 1;
    for (const listener of switchListeners) {
      listener();
    }
  }
};

/** The session's saved access token, or null; failures in Raycast's terms. */
const savedToken = (rejectedToken?: string) =>
  Effect.suspend(() => teakSession().credentials(rejectedToken)).pipe(
    Effect.map((saved) => {
      if (!saved) {
        return null;
      }
      tokenOwners.set(saved.accessToken, saved.ownerId);
      noteAccount(saved.ownerId);
      return saved.accessToken;
    }),
    Effect.mapError(asTeakError),
  );

/**
 * The token to go on with after a refused one. The request was written for
 * that token's account, so another account's never gets it.
 */
const sameAccount = (rejectedToken: string, token: string | null) =>
  token === null ||
  (tokenOwners.has(rejectedToken) &&
    tokenOwners.get(rejectedToken) === tokenOwners.get(token))
    ? Effect.succeed(token)
    : Effect.fail(new RaycastApiError("ACCOUNT_CHANGED"));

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

export interface TeakAccountOptions {
  oneAccount: boolean;
  startedIn?: Account;
}

/**
 * `oneAccount` ties every request to the account this command was showing
 * when the work began, before any question to the person, so work they meant
 * for one account never starts or goes on in another. `startedIn` names an
 * earlier account, as for an Undo. A command that hasn't seen an account yet
 * takes the first one it does.
 */
export const teakTokenProvider = (
  mode: AuthMode,
  { oneAccount, startedIn = account }: TeakAccountOptions,
): TokenProvider => {
  let started = startedIn;
  const requireStarted = (token: string) =>
    Effect.suspend(() => {
      const ownerId = tokenOwners.get(token);
      started ??= { ownerId };
      return !oneAccount || started.ownerId === ownerId
        ? Effect.succeed(token)
        : Effect.fail(new RaycastApiError("ACCOUNT_CHANGED"));
    });
  return {
    getAccessToken: () =>
      Effect.runPromise(
        Effect.suspend(() => {
          started ??= account;
          return savedToken();
        }).pipe(
          Effect.flatMap((token) => tokenOrSignIn(mode, token)),
          Effect.flatMap(requireStarted),
        ),
      ),
    onUnauthorized: (rejectedToken) =>
      Effect.runPromise(
        Effect.flatMap(savedToken(rejectedToken), (token) =>
          mode === "silent"
            ? Effect.succeed(token)
            : tokenOrSignIn(mode, token),
        ).pipe(Effect.flatMap((token) => sameAccount(rejectedToken, token))),
      ),
  };
};

export const teakAccessToken: Effect.Effect<string | null, Error> =
  savedToken();

export type SignOutResult = OAuthSignOutResult;

// Raycast 1.0 sign-ins for servers Teak no longer uses can't be
// disconnected, only forgotten here.
const forgetOtherLegacy = Effect.gen(function* () {
  const keys = yield* legacyKeys;
  yield* Effect.forEach(keys, forgetLegacy, { discard: true });
  return keys.length > 0;
});

// Sign Out is for the account on screen, not one another command signed in to.
const requireShownAccount = Effect.gen(function* () {
  const shown = account;
  const saved = yield* storage(() =>
    LocalStorage.getItem<string>(credentialsKey()),
  );
  const credentials = Result.try(
    () => JSON.parse(saved ?? "null") as OAuthCredentials | null,
  );
  if (!(shown && Result.isSuccess(credentials) && credentials.success)) {
    return;
  }
  const { ownerId } = credentials.success;
  if (ownerId !== shown.ownerId) {
    noteAccount(ownerId);
    yield* Effect.fail(new RaycastApiError("ACCOUNT_CHANGED"));
  }
});

export const signOutTeak: Effect.Effect<SignOutResult, unknown> = Effect.gen(
  function* () {
    yield* requireShownAccount;
    const result = yield* teakSession().signOut;
    return (yield* forgetOtherLegacy) ? "signed-out-here" : result;
  },
).pipe(Effect.mapError(unwrapped));
