import { Effect, ManagedRuntime, Predicate } from "effect";
import { FetchHttpClient, HttpClient, HttpClientRequest } from "effect/http";
import { HttpApiClient } from "effect/http-api";
import { WeekboardApi } from "../domain";

export type Client = HttpApiClient.ForApi<typeof WeekboardApi>;

const runtime = ManagedRuntime.make(FetchHttpClient.layer);

// The API's own errors carry a sentence meant for people. The rest means the server was not reached, or that something
// else answered in its place, like a proxy's sign-in page.
const API_ERRORS = ["Unauthorized", "NotFound", "Forbidden", "Invalid"];

const describe = (e: unknown, url: string) =>
  Predicate.hasProperty(e, "_tag") &&
  API_ERRORS.includes(String(e._tag)) &&
  Predicate.hasProperty(e, "message") &&
  Predicate.isString(e.message)
    ? e.message
    : `No usable answer from Weekboard at ${url}. Check the URL in the extension's settings.`;

/** The web app's typed client, signed in with a personal access token instead of a cookie. */
export const connect = (options: { readonly url: string; readonly token: string }) => {
  const url = options.url.trim().replace(/\/+$/, "");
  const client = HttpApiClient.make(WeekboardApi, {
    baseUrl: url,
    transformClient: HttpClient.mapRequest(HttpClientRequest.bearerToken(options.token.trim())),
  });
  return <A, E>(f: (client: Client) => Effect.Effect<A, E>): Promise<A> =>
    runtime.runPromise(
      client.pipe(
        Effect.flatMap(f),
        Effect.mapError((e: unknown) => new Error(describe(e, url))),
      ),
    );
};
