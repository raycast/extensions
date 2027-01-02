import { Effect, Layer } from "effect";
import { TeakApiError, TeakClient } from "teak-sdk/effect";
import {
  RaycastApiError,
  type RaycastApiErrorCode,
  toErrorCode,
} from "./apiErrors";
import { getApiBaseUrl } from "./constants";
import {
  type Account,
  type AuthMode,
  type TeakAccountOptions,
  teakTokenProvider,
} from "./oauth";

// Every Teak call in Raycast is an Effect on teak-sdk/effect's TeakClient.
// `teakLayer` builds the client for a way of signing in; `runTeak` is the
// one Promise boundary, for Raycast's own callbacks (actions, AI tools,
// no-view commands); views read through atoms (`atoms.ts`).

const DEFAULT_REQUEST_TIMEOUT_MS = 10_000;

const requestTimeoutMs = (): number => {
  const parsed = Number.parseInt(
    process.env.TEAK_API_REQUEST_TIMEOUT_MS ?? "",
    10,
  );
  return Number.isFinite(parsed) && parsed > 0
    ? parsed
    : DEFAULT_REQUEST_TIMEOUT_MS;
};

const logApiRequestFailure = (
  context: Record<string, unknown>,
  error?: unknown,
) =>
  Effect.sync(() =>
    console.error("[Teak Raycast] API request failed", {
      ...context,
      error:
        error instanceof Error
          ? {
              // A fetch error can quote the address it was given.
              message: error.message.replace(/\?\S*/g, ""),
              name: error.name,
            }
          : error,
    }),
  );

// An address without its query, which holds searches and signed upload links.
const loggedUrl = (url: string): string => {
  if (!URL.canParse(url)) {
    return "";
  }
  const { origin, pathname } = new URL(url);
  return `${origin}${pathname}`;
};

const loopbackUrl = (url: string): string | null => {
  if (!URL.canParse(url)) {
    return null;
  }
  const parsed = new URL(url);
  const hostname = parsed.hostname.toLowerCase();
  if (hostname !== "localhost" && !hostname.endsWith(".localhost")) {
    return null;
  }
  parsed.hostname = "127.0.0.1";
  return parsed.toString();
};

const send = (url: string, init?: RequestInit) =>
  Effect.tryPromise({
    // oxlint-disable-next-line teak/no-promise-code -- the SDK requests a raw Fetch implementation with its own AbortSignal.
    try: () => globalThis.fetch(url, init),
    catch: (error) => error,
  });

// A local API on `localhost` may only answer on 127.0.0.1, so a failed
// request is tried once more there before it counts as a network failure.
const fetchWithLoopbackFallback = ((
  input: RequestInfo | URL,
  init?: RequestInit,
) => {
  const url = input instanceof Request ? input.url : String(input);
  const method = init?.method ?? "GET";
  const fallbackUrl = loopbackUrl(url);
  return Effect.runPromise(
    send(url, init).pipe(
      Effect.catch((requestError) =>
        fallbackUrl
          ? send(fallbackUrl, init).pipe(
              Effect.tapError((error) =>
                logApiRequestFailure(
                  {
                    fallbackUrl: loggedUrl(fallbackUrl),
                    method,
                    url: loggedUrl(url),
                  },
                  error,
                ),
              ),
            )
          : Effect.andThen(
              logApiRequestFailure(
                { method, url: loggedUrl(url) },
                requestError,
              ),
              Effect.fail(requestError),
            ),
      ),
      Effect.catch((error) => Effect.die(error)),
    ),
  );
}) as typeof fetch;

/** `oneAccount` is for one piece of work; views outlive a change of account. */
export const teakLayer = (
  auth: AuthMode,
  options: TeakAccountOptions = { oneAccount: true },
) => {
  // Made now rather than with the client, to note the account at the start.
  const tokenProvider = teakTokenProvider(auth, options);
  return Layer.suspend(() =>
    TeakClient.layer({
      baseUrl: getApiBaseUrl(),
      fetch: fetchWithLoopbackFallback,
      timeoutMs: requestTimeoutMs(),
      tokenProvider,
      userAgent: "teak-raycast",
    }),
  );
};

const raycastCodeFor = (error: TeakApiError): RaycastApiErrorCode => {
  switch (error.status) {
    case 401:
      // A missing, expired or revoked sign-in: the browser sign-in is done again.
      return "SIGN_IN_REQUIRED";
    case 404:
      return toErrorCode(error.code, "NOT_FOUND");
    case 429:
      return "RATE_LIMITED";
    default:
      return toErrorCode(error.code, "REQUEST_FAILED");
  }
};

const asRaycastError = (
  error: TeakApiError | RaycastApiError,
): Effect.Effect<RaycastApiError> => {
  if (error instanceof RaycastApiError) {
    return Effect.succeed(error);
  }
  if (error.code === "NETWORK_ERROR" || error.code === "TIMEOUT") {
    return Effect.succeed(new RaycastApiError("NETWORK_ERROR"));
  }
  if (error.code === "PARSE_ERROR" && (error.status ?? 0) < 400) {
    return Effect.succeed(new RaycastApiError("REQUEST_FAILED", error.status));
  }
  const code = raycastCodeFor(error);
  return Effect.as(
    logApiRequestFailure({
      code,
      message: error.message,
      requestId: error.requestId,
      status: error.status,
    }),
    new RaycastApiError(code, error.status),
  );
};

/**
 * A Teak call with Raycast's errors: what the SDK refused, and what the
 * sign-in (Raycast's token provider) threw, as a `RaycastApiError`.
 */
export const withRaycastErrors = <A, R>(
  effect: Effect.Effect<A, TeakApiError | RaycastApiError, R>,
): Effect.Effect<A, RaycastApiError, R> =>
  effect.pipe(
    Effect.catchDefect((defect) =>
      defect instanceof RaycastApiError || defect instanceof TeakApiError
        ? Effect.fail(defect)
        : Effect.die(defect),
    ),
    Effect.catch((error) => Effect.flatMap(asRaycastError(error), Effect.fail)),
  );

/**
 * Runs a Teak call for a Promise caller: resolves with its value, or
 * rejects with the error it failed with (a `RaycastApiError` for API
 * failures), as Raycast's callbacks expect. It runs only for the account the
 * command shows now, or the earlier one it was `startedIn`.
 */
export const runTeak = <A, E>(
  effect: Effect.Effect<A, E, TeakClient>,
  auth: AuthMode,
  startedIn?: Account,
): Promise<A> =>
  Effect.runPromise(
    Effect.provide(effect, teakLayer(auth, { oneAccount: true, startedIn })),
  );
