import { afterEach, describe, expect, mock, test } from "bun:test";
import {
  createRaycastApiMock,
  raycastLocalStorageMock,
} from "./raycastApiMock";

const authorizeMock = mock(() => Promise.resolve("oauth-access-token"));
const removeTokensMock = mock<(providerId: string) => Promise<void>>(() =>
  Promise.resolve(),
);
const getTokensMock = mock<
  () => Promise<{ accessToken: string; refreshToken?: string } | undefined>
>(() => Promise.resolve(undefined));

const mockRaycastApi = (isDevelopment: boolean) => {
  mock.module("@raycast/api", () =>
    createRaycastApiMock(isDevelopment, {
      oauthClient: class {
        private readonly providerId: string;
        constructor(options: { providerId: string }) {
          this.providerId = options.providerId;
        }
        async getTokens() {
          const tokens = await getTokensMock();
          return tokens && { ...tokens, isExpired: () => false };
        }
        removeTokens() {
          return removeTokensMock(this.providerId);
        }
        setTokens() {
          return Promise.resolve();
        }
        authorizationRequest() {
          return Promise.resolve({
            codeVerifier: "verifier",
            redirectURI: "https://raycast.com/redirect",
          });
        }
        async authorize() {
          return { authorizationCode: await authorizeMock() };
        }
      },
    }),
  );
};

mockRaycastApi(false);

const {
  addCardToFolder,
  createCard,
  createSmartFolder,
  hasHiddenCards,
  listFolders,
  RaycastApiError,
  saveFileCard,
  searchCards,
  startTagOperation,
  updateCard,
} = await import("../lib/api");
const { signOutTeak, authorizeTeak, getStoredTeakAccessToken } =
  await import("../lib/oauth");

const sampleCard = {
  appUrl: "https://app.teakvault.com/?card=card_123",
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
const removedNamespaces = () =>
  removeTokensMock.mock.calls.map(([providerId]) => providerId);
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
      return Promise.resolve(
        Response.json({
          access_token: new URLSearchParams(String(init?.body)).get("code"),
          refresh_token: "refresh",
          expires_in: 300,
        }),
      );
    }
    return metadata
      ? Promise.resolve(Response.json(metadata))
      : transport(input, init);
  }) as typeof fetch;
const originalFetch = globalThis.fetch;
const originalRequestTimeout = process.env.TEAK_API_REQUEST_TIMEOUT_MS;

afterEach(() => {
  globalThis.fetch = originalFetch;
  process.env.TEAK_API_REQUEST_TIMEOUT_MS = originalRequestTimeout;
  authorizeMock.mockReset();
  authorizeMock.mockImplementation(() => Promise.resolve("oauth-access-token"));
  removeTokensMock.mockReset();
  removeTokensMock.mockImplementation(() => Promise.resolve());
  getTokensMock.mockReset();
  getTokensMock.mockImplementation(() => Promise.resolve(undefined));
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

  test("uses the local Core Worker for development requests", async () => {
    mockRaycastApi(true);
    const { searchCards: searchCardsInDev } = await import(
      `../lib/api?dev-fallback=${crypto.randomUUID()}`
    );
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

    expect([...new Set(capturedUrls)]).toEqual([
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

  // The pinned teak-sdk's types predate palette edits, so this pins that the
  // fields still reach the API in the body.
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
    for (const key of Object.keys(await raycastLocalStorageMock.allItems())) {
      await raycastLocalStorageMock.removeItem(key);
    }
    getTokensMock.mockResolvedValue({ accessToken: "saved" });
    globalThis.fetch = mock(() =>
      Promise.resolve(new Response(null, { status: 503 })),
    ) as unknown as typeof fetch;
    await expect(
      searchCards({ limit: 1 }, "interactive"),
    ).rejects.toMatchObject({
      code: "NETWORK_ERROR",
    });
    expect(authorizeMock).not.toHaveBeenCalled();
    expect(removeTokensMock).not.toHaveBeenCalled();
  });

  test("reauthorization discovery outage keeps credentials and reports a network failure", async () => {
    let discoveryReads = 0;
    let apiCalls = 0;
    const discovered = withDiscovery(
      mock(() => {
        apiCalls += 1;
        return createCardsResponse(401);
      }) as unknown as typeof fetch,
    );
    globalThis.fetch = ((input, init) => {
      if (String(input).includes("teak-oauth-clients")) {
        discoveryReads += 1;
      }
      if (discoveryReads >= 2 && String(input).includes(".well-known")) {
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
    expect(removeTokensMock).not.toHaveBeenCalled();
  });

  test("refreshes the OAuth token once after a 401", async () => {
    authorizeMock.mockReset();
    authorizeMock
      .mockImplementationOnce(() => Promise.resolve("stale-token"))
      .mockImplementationOnce(() => Promise.resolve("fresh-token"));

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
  });
});

describe("Raycast sign out", () => {
  test("disconnects the installation before removing its tokens", async () => {
    getTokensMock.mockResolvedValueOnce({
      accessToken: "access",
      refreshToken: "refresh",
    });
    globalThis.fetch = withDiscovery(
      mock((input: RequestInfo | URL, init?: RequestInit) => {
        expect(String(input)).toBe(
          "https://teakvault.com/api/v1/oauth/disconnect",
        );
        expect(init?.method).toBe("POST");
        expect(new Headers(init?.headers).get("authorization")).toBe(
          "Bearer access",
        );
        expect(removeTokensMock).not.toHaveBeenCalled();
        return Promise.resolve(new Response(null, { status: 204 }));
      }) as unknown as typeof fetch,
    );
    expect(await signOutTeak()).toBe("disconnected");
    expect(removedNamespaces()).toContain(workosNamespace);
  });

  test("waits for a running authorization and blocks refresh while signing out", async () => {
    let finishAuthorization: (token: string) => void = () => undefined;
    authorizeMock.mockImplementationOnce(
      () =>
        new Promise<string>((resolve) => {
          finishAuthorization = resolve;
        }),
    );
    globalThis.fetch = withDiscovery(
      mock(
        () => new Response(null, { status: 200 }),
      ) as unknown as typeof fetch,
    );
    const authorization = authorizeTeak();
    while (authorizeMock.mock.calls.length === 0) {
      await Promise.resolve();
    }
    const previousTokenReads = getTokensMock.mock.calls.length;
    const signOut = signOutTeak();
    await expect(authorizeTeak()).rejects.toThrow("sign-out is in progress");
    expect(await getStoredTeakAccessToken()).toBeNull();
    expect(getTokensMock.mock.calls.length).toBe(previousTokenReads);
    getTokensMock.mockResolvedValueOnce({
      accessToken: "fresh-access",
      refreshToken: "fresh-refresh",
    });
    globalThis.fetch = withDiscovery(
      mock((_input: RequestInfo | URL, init?: RequestInit) => {
        expect(new Headers(init?.headers).get("authorization")).toBe(
          "Bearer fresh-access",
        );
        return Promise.resolve(new Response(null, { status: 204 }));
      }) as unknown as typeof fetch,
    );
    finishAuthorization("fresh-access");
    await authorization;
    expect(await signOut).toBe("disconnected");
    expect(removedNamespaces()).toContain(workosNamespace);
  });

  test("handles an already-cleared session without revoking anything", async () => {
    getTokensMock.mockResolvedValueOnce(undefined);
    const fetchMock = mock();
    globalThis.fetch = withDiscovery(fetchMock as unknown as typeof fetch);
    await signOutTeak();
    expect(fetchMock).not.toHaveBeenCalled();
    expect(removedNamespaces()).toContain(workosNamespace);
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
    const calls: Array<{ body: unknown; method: string; url: string }> = [];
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
    const calls: Array<{ body: unknown; method: string; url: string }> = [];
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
