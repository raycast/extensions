import { afterEach, describe, expect, mock, spyOn, test } from "bun:test";
import { Effect } from "effect";
import {
  createRaycastApiMock,
  raycastLocalStorageMock,
  seedTeakSignIn,
} from "./raycastApiMock";

const authorizeMock = mock(() => Promise.resolve("oauth-access-token"));
const authorizeUrls: string[] = [];
// Raycast 1.0 kept each sign-in in a PKCE client of its own.
const legacyTokens = new Map<
  string,
  { accessToken: string; expiresIn?: number; refreshToken?: string }
>();
const REDIRECT_URI = "https://raycast.com/redirect?packageName=Extension";

const mockRaycastApi = (isDevelopment: boolean) => {
  mock.module("@raycast/api", () =>
    createRaycastApiMock(isDevelopment, {
      oauthClient: class {
        private readonly providerId: string;
        constructor(options: { providerId?: string }) {
          this.providerId = options.providerId ?? "";
        }
        getTokens() {
          const tokens = legacyTokens.get(this.providerId);
          return Promise.resolve(
            tokens && { ...tokens, updatedAt: new Date() },
          );
        }
        removeTokens() {
          legacyTokens.delete(this.providerId);
          return Promise.resolve();
        }
        authorizationRequest() {
          return Promise.resolve({ redirectURI: REDIRECT_URI });
        }
        async authorize({ url }: { url: string }) {
          authorizeUrls.push(url);
          return { authorizationCode: await authorizeMock() };
        }
      },
    }),
  );
};

mockRaycastApi(false);

const api = await import("../lib/api");
const { RaycastApiError } = api;
type Auth = Parameters<typeof api.runTeak>[1];

const viaRunTeak =
  <Args extends unknown[], A, E>(
    call: (...args: Args) => Parameters<typeof api.runTeak<A, E>>[0],
  ) =>
  (...args: [...Args, Auth]) =>
    api.runTeak(call(...(args.slice(0, -1) as Args)), args.at(-1) as Auth);

const addCardToFolder = viaRunTeak(api.addCardToFolder);
const createCard = viaRunTeak(api.createCard);
const createSmartFolder = viaRunTeak(api.createSmartFolder);
const saveFileCard = viaRunTeak(api.saveFileCard);
const searchCards = viaRunTeak(api.searchCards);
const startTagOperation = viaRunTeak(api.startTagOperation);
const updateCard = viaRunTeak(api.updateCard);
const hasHiddenCards = (auth: Auth) => api.runTeak(api.hasHiddenCards, auth);
const listFolders = (auth: Auth) => api.runTeak(api.listFolders, auth);
const { signOutTeak, teakAccessToken } = await import("../lib/oauth");

const sampleCard = {
  appUrl: "https://teakvault.com/app/?card=card_123",
  id: "card_123",
  type: "link",
  content: "https://teakvault.com",
  notes: null,
  url: "https://teakvault.com",
  tags: ["design"],
  aiTags: ["inspiration"],
  aiSummary: "A link card",
  isFavorited: true,
  createdAt: 1_739_250_000_000,
  updatedAt: 1_739_250_000_000,
  fileUrl: null,
  thumbnailUrl: null,
  screenshotUrl: null,
  linkPreviewImageUrl: null,
  metadataTitle: "Teak",
  title: "Teak",
  metadataDescription: "Personal knowledge hub",
};

const createCardsResponse = (
  status = 200,
  body: Record<string, unknown> = {},
) => {
  const payload =
    status === 200 && Object.keys(body).length === 0
      ? { items: [sampleCard], pageInfo: { hasMore: false, nextCursor: null } }
      : body;

  return new Response(JSON.stringify(payload), {
    headers: { "Content-Type": "application/json" },
    status,
  });
};

const workosIssuer = "https://scholarly-hay-77.authkit.app";
const workosClient = "client_01M47GV3CYKFW0H78W0XYKGTM5";
const workosNamespace = `teak:https://teakvault.com/api/v1|${workosIssuer}|${workosClient}`;
const CREDENTIALS_KEY = "teak.oauth.credentials:https://teakvault.com/api";
const savedCredentials = async () =>
  (await raycastLocalStorageMock.allItems())[CREDENTIALS_KEY];
const withDiscovery = (transport: typeof fetch): typeof fetch =>
  ((input, init) => {
    const url = String(input);
    const issuer = workosIssuer;
    let metadata: unknown;
    if (url.includes("oauth-protected-resource")) {
      metadata = {
        resource: "https://teakvault.com/mcp",
        authorization_servers: [issuer],
      };
    } else if (url.includes("teak-oauth-clients")) {
      metadata = {
        primary: "workos",
        issuer,
        clients: Object.fromEntries(
          ["cli", "raycast", "chrome", "firefox", "safari"].map((surface) => [
            surface,
            workosClient,
          ]),
        ),
        resource: "https://teakvault.com/mcp",
        authorization_endpoint: `${issuer}/authorize`,
        token_endpoint: `${issuer}/oauth2/token`,
        code_challenge_methods_supported: ["S256"],
      };
    } else if (url.includes("oauth-authorization-server")) {
      metadata = {
        issuer,
        code_challenge_methods_supported: ["S256"],
        authorization_endpoint: `${issuer}/authorize`,
        token_endpoint: `${issuer}/oauth2/token`,
      };
    } else if (url.endsWith("/oauth2/token")) {
      const grant = new URLSearchParams(String(init?.body));
      return Promise.resolve(
        Response.json({
          access_token:
            grant.get("grant_type") === "refresh_token"
              ? "fresh-token"
              : grant.get("code"),
          refresh_token: "refresh",
          expires_in: 300,
        }),
      );
    } else if (url.endsWith("/v1/me")) {
      return Promise.resolve(Response.json({ data: { id: "user_1" } }));
    }
    return metadata
      ? Promise.resolve(Response.json(metadata))
      : Promise.resolve(transport(input, init));
  }) as typeof fetch;
const originalFetch = globalThis.fetch;
const originalRequestTimeout = process.env.TEAK_API_REQUEST_TIMEOUT_MS;

afterEach(async () => {
  for (const key of Object.keys(await raycastLocalStorageMock.allItems())) {
    await raycastLocalStorageMock.removeItem(key);
  }
  globalThis.fetch = originalFetch;
  process.env.TEAK_API_REQUEST_TIMEOUT_MS = originalRequestTimeout;
  authorizeMock.mockReset();
  authorizeMock.mockImplementation(() => Promise.resolve("oauth-access-token"));
  authorizeUrls.length = 0;
  legacyTokens.clear();
  mockRaycastApi(false);
});

describe("raycast request handling", () => {
  test("sends the access token, the Raycast user agent and a JSON body type", async () => {
    const captured: Headers[] = [];
    const fetchMock = mock((_input: RequestInfo | URL, init?: RequestInit) => {
      captured.push(new Headers(init?.headers));
      return init?.method === "POST"
        ? new Response(
            JSON.stringify({
              appUrl: null,
              cardId: "card_1",
              status: "created",
            }),
            { headers: { "Content-Type": "application/json" }, status: 201 },
          )
        : createCardsResponse();
    });
    globalThis.fetch = withDiscovery(fetchMock as unknown as typeof fetch);

    await searchCards({ limit: 1 }, "interactive");
    await createCard({ content: "Hello" }, "interactive");

    const [listHeaders, createHeaders] = captured;
    expect(listHeaders?.get("authorization")).toBe("Bearer oauth-access-token");
    expect(listHeaders?.get("user-agent")).toBe("teak-raycast");
    expect(createHeaders?.get("authorization")).toBe(
      "Bearer oauth-access-token",
    );
    expect(createHeaders?.get("content-type")).toBe("application/json");
  });

  test("maps fetch failures to NETWORK_ERROR", async () => {
    globalThis.fetch = withDiscovery(
      mock(() => {
        throw new Error("Connection failed");
      }) as unknown as typeof fetch,
    );

    try {
      await searchCards({ limit: 1 }, "interactive");
      expect.unreachable();
    } catch (error) {
      expect(error).toBeInstanceOf(RaycastApiError);
      expect((error as InstanceType<typeof RaycastApiError>).code).toBe(
        "NETWORK_ERROR",
      );
    }
  });

  test.each([
    "https://uploads.teak.test/file",
    // Tried again on 127.0.0.1, which logs both addresses.
    "http://localhost:4102/file",
  ])(
    "logs a failed request without its search or signed link: %s",
    async (uploads) => {
      const signed = `${uploads}?signature=secret-signature`;
      const logged = spyOn(console, "error").mockImplementation(
        () => undefined,
      );
      globalThis.fetch = withDiscovery(
        mock((input: RequestInfo | URL) => {
          if (String(input).endsWith("/uploads")) {
            return Promise.resolve(
              Response.json({
                expiresIn: 900,
                fileKey: "users/u/file/poster.png",
                maxFileSize: 104_857_600,
                method: "PUT",
                uploadUrl: signed,
              }),
            );
          }
          throw new Error(`Unable to connect to ${String(input)}`);
        }) as unknown as typeof fetch,
      );
      try {
        await expect(
          searchCards({ limit: 1, query: "secret-search" }, "interactive"),
        ).rejects.toThrow();
        await expect(
          saveFileCard(import.meta.path, { source: "raycast" }, "interactive"),
        ).rejects.toThrow();
        const lines = JSON.stringify(logged.mock.calls);
        expect(lines).toContain("https://teakvault.com/api/v1/cards");
        expect(lines).toContain(uploads);
        expect(lines).not.toContain("secret");
      } finally {
        logged.mockRestore();
      }
    },
  );

  test("uses the local backend for development requests", async () => {
    mockRaycastApi(true);
    const dev = await import(`../lib/api?dev-fallback=${crypto.randomUUID()}`);
    const searchCardsInDev = (input: { limit: number }) =>
      dev.runTeak(dev.searchCards(input), "interactive");
    const capturedUrls: string[] = [];

    globalThis.fetch = withDiscovery(
      mock((input: RequestInfo | URL) => {
        capturedUrls.push(String(input));
        throw new Error("Connection failed");
      }) as unknown as typeof fetch,
    );

    try {
      await searchCardsInDev({ limit: 1 });
      expect.unreachable();
    } catch (error) {
      expect(error).toBeInstanceOf(RaycastApiError);
      expect((error as InstanceType<typeof RaycastApiError>).code).toBe(
        "NETWORK_ERROR",
      );
    }

    const sorted = (raw: string) => {
      const url = new URL(raw);
      url.searchParams.sort();
      return url.toString();
    };
    expect([...new Set(capturedUrls.map(sorted))]).toEqual([
      "http://127.0.0.1:4102/api/v1/cards?include=content%2Cmetadata%2Cprocessing&limit=1",
    ]);
  });

  test.each([
    [401, "SIGN_IN_REQUIRED"],
    [404, "NOT_FOUND"],
    [429, "RATE_LIMITED"],
  ])("maps a non-JSON %i response by its status", async (status, code) => {
    globalThis.fetch = withDiscovery(
      mock(
        async () => new Response("<html>Too many requests</html>", { status }),
      ) as unknown as typeof fetch,
    );

    try {
      await searchCards({ limit: 1 }, "interactive");
      expect.unreachable();
    } catch (error) {
      expect(error).toBeInstanceOf(RaycastApiError);
      expect((error as InstanceType<typeof RaycastApiError>).code).toBe(code);
    }
  });

  test("maps API configuration failures to CONFIG_ERROR", async () => {
    globalThis.fetch = withDiscovery(
      mock(
        async () =>
          new Response(
            JSON.stringify({
              code: "CONFIG_ERROR",
              error: "Missing or invalid API configuration",
            }),
            {
              headers: { "Content-Type": "application/json" },
              status: 500,
            },
          ),
      ) as unknown as typeof fetch,
    );

    try {
      await searchCards({ limit: 1 }, "interactive");
      expect.unreachable();
    } catch (error) {
      expect(error).toBeInstanceOf(RaycastApiError);
      expect((error as InstanceType<typeof RaycastApiError>).code).toBe(
        "CONFIG_ERROR",
      );
    }
  });

  test("updateCard sends palette color edits in the body", async () => {
    let capturedBody: unknown = null;

    globalThis.fetch = withDiscovery(
      mock((_input: RequestInfo | URL, init?: RequestInit) => {
        capturedBody = init?.body ? JSON.parse(String(init.body)) : null;
        return createCardsResponse(200, sampleCard);
      }) as unknown as typeof fetch,
    );

    await updateCard(
      "card_123",
      { addColors: ["#00FF00"], removeColors: ["#FF0000"] },
      "interactive",
    );

    expect(capturedBody).toEqual({
      addColors: ["#00FF00"],
      removeColors: ["#FF0000"],
    });
  });

  test("discovery outage remains a connection failure without opening sign-in", async () => {
    globalThis.fetch = mock(() =>
      Promise.resolve(new Response(null, { status: 503 })),
    ) as unknown as typeof fetch;
    await expect(
      searchCards({ limit: 1 }, "interactive"),
    ).rejects.toMatchObject({
      code: "NETWORK_ERROR",
    });
    expect(authorizeMock).not.toHaveBeenCalled();
  });

  test("signs in through Raycast's browser hand-off with Teak's client and state", async () => {
    globalThis.fetch = withDiscovery(
      mock(() => createCardsResponse()) as unknown as typeof fetch,
    );
    await searchCards({ limit: 1 }, "interactive");
    const url = new URL(authorizeUrls[0] ?? "");
    expect(url.origin + url.pathname).toBe(`${workosIssuer}/authorize`);
    expect(url.searchParams.get("client_id")).toBe(workosClient);
    expect(url.searchParams.get("redirect_uri")).toBe(REDIRECT_URI);
    expect(url.searchParams.get("code_challenge_method")).toBe("S256");
    expect(JSON.parse((await savedCredentials()) ?? "{}")).toMatchObject({
      accessToken: "oauth-access-token",
      ownerId: "user_1",
      origin: "https://teakvault.com/api",
    });
  });

  describe("a save Teak refuses with a 401", () => {
    // Every `/v1/cards` request's token; the first one is refused.
    const serveRefusal = (onRefused: () => Promise<unknown>) => {
      const seen: string[] = [];
      const discovery = withDiscovery(
        mock(async (_input: RequestInfo | URL, init?: RequestInit) => {
          seen.push(new Headers(init?.headers).get("authorization") ?? "");
          if (seen.length === 1) {
            await onRefused();
            return new Response(null, { status: 401 });
          }
          return Response.json(
            { appUrl: null, cardId: "card_1", status: "created" },
            { status: 201 },
          );
        }) as unknown as typeof fetch,
      );
      globalThis.fetch = discovery;
      return seen;
    };
    const signInAs = async (accessToken: string, ownerId: string) => {
      await seedTeakSignIn({ accessToken });
      const saved = JSON.parse((await savedCredentials()) ?? "{}");
      await raycastLocalStorageMock.setItem(
        CREDENTIALS_KEY,
        JSON.stringify({
          ...saved,
          ownerId,
          refreshToken: `${accessToken}-refresh`,
        }),
      );
    };

    test("is sent again for the same account", async () => {
      await signInAs("first", "user_1");
      const seen = serveRefusal(() => Promise.resolve());
      await createCard({ content: "Hello" }, "silent");
      expect(seen).toEqual(["Bearer first", "Bearer fresh-token"]);
    });

    test("isn't sent to an account another command signed in to", async () => {
      await signInAs("first", "user_1");
      const seen = serveRefusal(() => signInAs("second", "user_2"));
      await expect(
        createCard({ content: "Hello" }, "silent"),
      ).rejects.toMatchObject({ code: "ACCOUNT_CHANGED" });
      expect(seen).toEqual(["Bearer first"]);
      // Asking again is for the account signed in now.
      await createCard({ content: "Hello" }, "silent");
      expect(seen.at(-1)).toBe("Bearer second");
    });

    test("isn't sent to another account its own sign-in ends on", async () => {
      await signInAs("first", "user_2");
      // The browser signs in as user_1.
      const seen = serveRefusal(() =>
        raycastLocalStorageMock.removeItem(CREDENTIALS_KEY),
      );
      await expect(
        createCard({ content: "Hello" }, "interactive"),
      ).rejects.toMatchObject({ code: "ACCOUNT_CHANGED" });
      expect(authorizeMock).toHaveBeenCalledTimes(1);
      expect(seen).toEqual(["Bearer first"]);
    });
  });

  describe("a Raycast 1.0 sign-in", () => {
    const LEGACY_PREFIX = `teak.oauth.provider:${encodeURIComponent("https://teakvault.com/api/v1")}:`;
    const retiredNamespace =
      "teak:https://teakvault.com/api/v1|https://retired.authkit.app|client_retired";
    const seedLegacy = async (
      providerId: string,
      tokens: {
        accessToken: string;
        expiresIn?: number;
        refreshToken?: string;
      },
    ) => {
      const [, issuer, clientId] = providerId.split("|");
      await raycastLocalStorageMock.setItem(
        `${LEGACY_PREFIX}${providerId}`,
        JSON.stringify({
          apiBaseUrl: "https://teakvault.com/api/v1",
          providerId,
          issuer,
          clientId,
        }),
      );
      legacyTokens.set(providerId, tokens);
    };
    const refreshable = {
      accessToken: "legacy-access",
      expiresIn: 300,
      refreshToken: "legacy-refresh",
    };
    const storedKeys = async () =>
      Object.keys(await raycastLocalStorageMock.allItems());
    const seen: string[] = [];
    const serveCards = () => {
      seen.length = 0;
      globalThis.fetch = withDiscovery(
        mock((input: RequestInfo | URL, init?: RequestInit) => {
          seen.push(new Headers(init?.headers).get("authorization") ?? "");
          return String(input).endsWith("/oauth/disconnect")
            ? new Response(null, { status: 204 })
            : createCardsResponse();
        }) as unknown as typeof fetch,
      );
    };

    test("is kept through the update", async () => {
      await seedLegacy(workosNamespace, refreshable);
      serveCards();
      await Effect.runPromise(teakAccessToken);
      await searchCards({ limit: 1 }, "silent");
      expect(seen).toEqual(["Bearer legacy-access"]);
      expect(authorizeMock).not.toHaveBeenCalled();
      expect(legacyTokens.size).toBe(0);
      expect(await storedKeys()).toEqual([CREDENTIALS_KEY]);
    });

    test("stays when the new copy can't be saved, and moves on the next try", async () => {
      await seedLegacy(workosNamespace, refreshable);
      serveCards();
      const { setItem } = raycastLocalStorageMock;
      raycastLocalStorageMock.setItem = () =>
        Promise.reject(new Error("disk full"));
      try {
        await expect(searchCards({ limit: 1 }, "silent")).rejects.toThrow();
      } finally {
        raycastLocalStorageMock.setItem = setItem;
      }
      expect(legacyTokens.get(workosNamespace)).toEqual(refreshable);
      expect(await storedKeys()).toEqual([
        `${LEGACY_PREFIX}${workosNamespace}`,
      ]);

      await searchCards({ limit: 1 }, "silent");
      expect(seen).toEqual(["Bearer legacy-access"]);
    });

    test("for another server is neither used nor deleted", async () => {
      const retired = { ...refreshable, accessToken: "retired-access" };
      await seedLegacy(retiredNamespace, retired);
      await seedLegacy(workosNamespace, refreshable);
      serveCards();
      await searchCards({ limit: 1 }, "silent");
      expect(seen).toEqual(["Bearer legacy-access"]);
      expect([...legacyTokens]).toEqual([[retiredNamespace, retired]]);
      expect((await storedKeys()).toSorted()).toEqual([
        CREDENTIALS_KEY,
        `${LEGACY_PREFIX}${retiredNamespace}`,
      ]);

      // Signing out leaves no sign-in behind, and says one wasn't told.
      expect(await Effect.runPromise(signOutTeak)).toBe("signed-out-here");
      expect(legacyTokens.size).toBe(0);
      expect(await storedKeys()).toEqual([]);
    });

    test("without a refresh token is used where it is until it expires", async () => {
      const accessOnly = { accessToken: "access-only", expiresIn: 300 };
      await seedLegacy(workosNamespace, accessOnly);
      serveCards();
      await searchCards({ limit: 1 }, "silent");
      expect(seen).toEqual(["Bearer access-only"]);
      expect(legacyTokens.get(workosNamespace)).toEqual(accessOnly);

      legacyTokens.set(workosNamespace, { ...accessOnly, expiresIn: 0 });
      await expect(searchCards({ limit: 1 }, "silent")).rejects.toMatchObject({
        code: "SIGN_IN_REQUIRED",
      });
      // A 1.0 sign-in doesn't say whose it is, so what was started in it
      // isn't sent for the account signed in now; what is started next is.
      await expect(
        searchCards({ limit: 1 }, "interactive"),
      ).rejects.toMatchObject({ code: "ACCOUNT_CHANGED" });
      await searchCards({ limit: 1 }, "interactive");
      expect(seen.at(-1)).toBe("Bearer oauth-access-token");
      expect(await storedKeys()).toEqual([CREDENTIALS_KEY]);
    });

    test("without a refresh token is disconnected by signing out", async () => {
      await seedLegacy(workosNamespace, {
        accessToken: "access-only",
        expiresIn: 300,
      });
      serveCards();
      expect(await Effect.runPromise(signOutTeak)).toBe("disconnected");
      expect(seen).toEqual(["Bearer access-only"]);
      expect(await storedKeys()).toEqual([]);
      expect(legacyTokens.size).toBe(0);
    });
  });

  test("a no-view command without a sign-in asks to sign in instead of opening the browser", async () => {
    globalThis.fetch = withDiscovery(
      mock(() => createCardsResponse()) as unknown as typeof fetch,
    );
    await expect(searchCards({ limit: 1 }, "silent")).rejects.toMatchObject({
      code: "SIGN_IN_REQUIRED",
    });
    expect(authorizeMock).not.toHaveBeenCalled();
  });

  test("reauthorization discovery outage keeps credentials and reports a network failure", async () => {
    globalThis.fetch = withDiscovery(
      mock(() => createCardsResponse()) as unknown as typeof fetch,
    );
    await searchCards({ limit: 1 }, "interactive");
    let apiCalls = 0;
    const discovered = withDiscovery(
      mock(() => {
        apiCalls += 1;
        return createCardsResponse(401);
      }) as unknown as typeof fetch,
    );
    globalThis.fetch = ((input, init) => {
      if (String(input).includes(".well-known")) {
        return Promise.resolve(new Response(null, { status: 503 }));
      }
      return discovered(input, init);
    }) as typeof fetch;
    await expect(
      searchCards({ limit: 1 }, "interactive"),
    ).rejects.toMatchObject({
      code: "NETWORK_ERROR",
    });
    expect(apiCalls).toBe(1);
    expect(await savedCredentials()).toBeDefined();
  });

  test("refreshes the OAuth token once after a 401", async () => {
    authorizeMock.mockImplementationOnce(() => Promise.resolve("stale-token"));
    const seenTokens: string[] = [];
    let call = 0;
    globalThis.fetch = withDiscovery(
      mock((_input: RequestInfo | URL, init?: RequestInit) => {
        seenTokens.push(new Headers(init?.headers).get("authorization") ?? "");
        call += 1;
        return call === 1 ? createCardsResponse(401) : createCardsResponse();
      }) as unknown as typeof fetch,
    );

    await searchCards({ limit: 1 }, "interactive");

    expect(seenTokens).toEqual(["Bearer stale-token", "Bearer fresh-token"]);
    expect(authorizeMock).toHaveBeenCalledTimes(1);
  });
});

describe("Raycast sign out", () => {
  test("disconnects the installation, then clears its sign-in", async () => {
    globalThis.fetch = withDiscovery(
      mock(() => createCardsResponse()) as unknown as typeof fetch,
    );
    await searchCards({ limit: 1 }, "interactive");
    const disconnects: string[] = [];
    globalThis.fetch = withDiscovery(
      mock(async (input: RequestInfo | URL, init?: RequestInit) => {
        expect(String(input)).toBe(
          "https://teakvault.com/api/v1/oauth/disconnect",
        );
        expect(init?.method).toBe("POST");
        disconnects.push(new Headers(init?.headers).get("authorization") ?? "");
        expect(await savedCredentials()).toBeDefined();
        return new Response(null, { status: 204 });
      }) as unknown as typeof fetch,
    );
    expect(await Effect.runPromise(signOutTeak)).toBe("disconnected");
    expect(disconnects).toEqual(["Bearer oauth-access-token"]);
    expect(await savedCredentials()).toBeUndefined();
  });

  test("handles an already-cleared session without revoking anything", async () => {
    const fetchMock = mock();
    globalThis.fetch = withDiscovery(fetchMock as unknown as typeof fetch);
    expect(await Effect.runPromise(signOutTeak)).toBe("disconnected");
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe("raycast files, folders and tags", () => {
  test("uploads a file, then saves it with the upload's key and ETag", async () => {
    const { mkdtempSync, writeFileSync } = await import("node:fs");
    const { join } = await import("node:path");
    const { tmpdir } = await import("node:os");
    const filePath = join(
      mkdtempSync(join(tmpdir(), "teak-raycast-")),
      "poster.png",
    );
    writeFileSync(filePath, "png-bytes");
    const calls: { body: unknown; method: string; url: string }[] = [];
    globalThis.fetch = withDiscovery(
      mock((input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input);
        calls.push({ body: init?.body, method: String(init?.method), url });
        if (url.endsWith("/uploads")) {
          return Promise.resolve(
            Response.json({
              expiresIn: 900,
              fileKey: "users/u/file/poster.png",
              maxFileSize: 104_857_600,
              method: "PUT",
              uploadUrl: "https://files.example/put",
            }),
          );
        }
        if (url === "https://files.example/put") {
          return Promise.resolve(
            new Response(null, { headers: { ETag: '"etag-1"' }, status: 200 }),
          );
        }
        return Promise.resolve(
          Response.json({
            appUrl: null,
            card: null,
            cardId: "card_f",
            status: "created",
          }),
        );
      }) as unknown as typeof fetch,
    );

    const saved = await saveFileCard(
      filePath,
      { source: "raycast_finder" },
      "interactive",
    );

    expect(saved.cardId).toBe("card_f");
    expect(calls.map((call) => `${call.method} ${call.url}`)).toEqual([
      "POST https://teakvault.com/api/v1/uploads",
      "PUT https://files.example/put",
      "POST https://teakvault.com/api/v1/cards",
    ]);
    expect(JSON.parse(String(calls[0]?.body))).toEqual({
      fileName: "poster.png",
      fileSize: 9,
      mimeType: "image/png",
    });
    expect(JSON.parse(String(calls[2]?.body))).toMatchObject({
      fileEtag: '"etag-1"',
      fileKey: "users/u/file/poster.png",
      source: "raycast_finder",
    });
  });

  describe("folders and tags", () => {
    const calls: { body: unknown; method: string; url: string }[] = [];
    const respondWith = (response: () => Response) => {
      calls.length = 0;
      globalThis.fetch = withDiscovery(
        mock((input: RequestInfo | URL, init?: RequestInit) => {
          calls.push({
            body: init?.body ? JSON.parse(String(init.body)) : null,
            method: init?.method ?? "GET",
            url: String(input),
          });
          return Promise.resolve(response());
        }) as unknown as typeof fetch,
      );
    };
    const json = (body: unknown, status = 200) =>
      new Response(JSON.stringify(body), {
        headers: { "Content-Type": "application/json" },
        status,
      });

    test("rejects a folder list the extension can't read", async () => {
      respondWith(() => json({ items: [{ id: "folder_1" }] }));
      await expect(listFolders("interactive")).rejects.toBeInstanceOf(
        RaycastApiError,
      );
    });

    test("creates a smart folder from a search", async () => {
      respondWith(() =>
        json(
          {
            cardCount: null,
            color: null,
            createdAt: 1,
            id: "folder_3",
            kind: "smart",
            name: "Unread links",
            query: "is:todo",
            updatedAt: 1,
          },
          201,
        ),
      );
      await createSmartFolder(
        { name: "Unread links", query: "is:todo" },
        "interactive",
      );
      expect(calls[0]).toEqual({
        body: { kind: "smart", name: "Unread links", query: "is:todo" },
        method: "POST",
        url: "https://teakvault.com/api/v1/folders",
      });
    });

    test("says so when a folder with that name already exists", async () => {
      respondWith(() =>
        json(
          {
            code: "CONFLICT",
            error: "A folder with this name already exists",
          },
          409,
        ),
      );
      const failure = await createSmartFolder(
        { name: "Reading list", query: "is:todo" },
        "interactive",
      ).catch((error: unknown) => error);
      expect(failure).toBeInstanceOf(RaycastApiError);
      expect((failure as InstanceType<typeof RaycastApiError>).code).toBe(
        "FOLDER_EXISTS",
      );
      expect((failure as Error).message).toContain("already exists");
    });

    test("adds a card to a folder and reports cards that couldn't be added", async () => {
      respondWith(() =>
        json({
          failedIds: ["card_123"],
          folderLimitIds: ["card_123"],
          updatedIds: [],
        }),
      );
      const result = await addCardToFolder(
        "folder_1",
        " card_123 ",
        "interactive",
      );
      expect(calls[0]).toEqual({
        body: { cardIds: ["card_123"] },
        method: "POST",
        url: "https://teakvault.com/api/v1/folders/folder_1/cards",
      });
      expect(result.folderLimitIds).toEqual(["card_123"]);
    });

    test("maps a running tag change to its own error", async () => {
      respondWith(() =>
        json({ code: "TAG_OPERATION_RUNNING", error: "busy" }, 409),
      );
      const failure = await startTagOperation(
        { kind: "delete", tag: "design" },
        "interactive",
      ).catch((error: unknown) => error);
      expect(failure).toBeInstanceOf(RaycastApiError);
      expect((failure as InstanceType<typeof RaycastApiError>).code).toBe(
        "TAG_OPERATION_RUNNING",
      );
    });

    test("finds hidden cards by checking both hidden tags", async () => {
      respondWith(() =>
        json({ items: [], pageInfo: { hasMore: false, nextCursor: null } }),
      );
      expect(await hasHiddenCards("interactive")).toBe(false);
      expect(
        calls.map((call) => new URL(call.url).searchParams.get("tag")).sort(),
      ).toEqual(["hidden", "secret"]);
      respondWith(() =>
        json({
          items: [sampleCard],
          pageInfo: { hasMore: false, nextCursor: null },
        }),
      );
      expect(await hasHiddenCards("interactive")).toBe(true);
    });
  });
});
