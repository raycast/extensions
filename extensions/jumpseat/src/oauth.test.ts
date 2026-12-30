import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  environment: {
    launchType: "userInitiated",
    supportPath: `${process.env.TMPDIR ?? "/tmp"}/jumpseat-oauth-test-${process.pid}`,
  },
  clearCache: vi.fn(),
  migrateCache: vi.fn(),
  authorizationRequest: vi.fn(),
  authorize: vi.fn(),
  getTokens: vi.fn(),
  removeTokens: vi.fn(),
  getItem: vi.fn(),
  removeItem: vi.fn(),
  setItem: vi.fn(),
  setTokens: vi.fn(),
  getConfiguration: vi.fn(),
}));

vi.mock("@raycast/api", () => ({
  environment: mocks.environment,
  LaunchType: { UserInitiated: "userInitiated", Background: "background" },
  LocalStorage: {
    getItem: mocks.getItem,
    removeItem: mocks.removeItem,
    setItem: mocks.setItem,
  },
  OAuth: {
    RedirectMethod: { Web: "web" },
    PKCEClient: class {
      authorizationRequest = mocks.authorizationRequest;
      authorize = mocks.authorize;
      getTokens = mocks.getTokens;
      removeTokens = mocks.removeTokens;
      setTokens = mocks.setTokens;
    },
  },
}));

vi.mock("./flight-cache", () => ({
  clearFlightCache: mocks.clearCache,
  migrateFlightCache: mocks.migrateCache,
}));

vi.mock("./config", () => ({
  getJumpseatConfiguration: mocks.getConfiguration,
}));

import {
  clearJumpseatAuthorization,
  getJumpseatAccessToken,
  reconnectJumpseat,
  refreshJumpseatAccessToken,
  startJumpseatCommand,
} from "./oauth";

describe("fresh authorization", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    mocks.getTokens.mockResolvedValue(undefined);
    mocks.setTokens.mockResolvedValue(undefined);
    mocks.setItem.mockResolvedValue(undefined);
    mocks.removeItem.mockResolvedValue(undefined);
    mocks.authorizationRequest.mockResolvedValue({
      redirectURI: "https://raycast.com/callback",
      codeVerifier: "verifier",
    });
    mocks.authorize.mockResolvedValue({ authorizationCode: "code" });
    mocks.getConfiguration.mockReturnValue({
      apiBaseUrl: "https://api.withjumpseat.com",
      webBaseUrl: "https://app.withjumpseat.com",
      authBaseUrl: "https://auth.withjumpseat.com",
    });
  });

  afterEach(() => {
    mocks.environment.launchType = "userInitiated";
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it("never starts discovery during polling or a signed-out background launch", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    await expect(getJumpseatAccessToken()).rejects.toThrow("Sign in");
    mocks.environment.launchType = "background";
    await expect(startJumpseatCommand()).rejects.toThrow(
      "Open Upcoming Flights",
    );
    await expect(reconnectJumpseat()).rejects.toThrow("Open Upcoming Flights");
    expect(fetchMock).not.toHaveBeenCalled();
    expect(mocks.authorizationRequest).not.toHaveBeenCalled();
  });

  it("still refreshes an expired background grant without discovery", async () => {
    mocks.environment.launchType = "background";
    mocks.getTokens.mockResolvedValue({
      accessToken: "previous",
      refreshToken: "refresh",
      isExpired: () => true,
    });
    mocks.getItem.mockImplementation(
      async (key: string) =>
        ({
          "jumpseat-auth-configuration": "https://api.withjumpseat.com",
          "jumpseat-auth-protocol": "central",
          "jumpseat-auth-issuer": "https://auth.withjumpseat.com",
        })[key],
    );
    const fetchMock = vi.fn().mockResolvedValue(
      Response.json({
        access_token: "new",
        refresh_token: "rotated",
        token_type: "Bearer",
        expires_in: 3600,
      }),
    );
    vi.stubGlobal("fetch", fetchMock);
    await startJumpseatCommand();
    expect(fetchMock).toHaveBeenCalledOnce();
    expect(String(fetchMock.mock.calls[0][0])).toBe(
      "https://auth.withjumpseat.com/oauth/token",
    );
    expect(mocks.authorizationRequest).not.toHaveBeenCalled();
  });

  it.each([
    ["120", 120],
    ["Tue, 01 Jan 2030 00:01:30 GMT", 90],
    ["Tuesday, 01-Jan-30 00:01:30 GMT", 90],
    ["Tue Jan  1 00:01:30 2030", 90],
    ["86400", 86400],
    ["86401", 60],
    ["9999999999999999999999999", 60],
    ["Wed, 02 Jan 2030 00:00:01 GMT", 60],
    ["-45", 60],
    ["2030-01-01T00:01:30Z", 60],
    ["Mon, 01 Jan 2030 00:01:30 GMT", 60],
    ["invalid", 60],
    [null, 60],
  ])(
    "backs off across commands after discovery 429 with Retry-After %s",
    async (header, seconds) => {
      vi.useFakeTimers({ toFake: ["Date"] });
      const now = Date.parse("2030-01-01T00:00:00Z");
      vi.setSystemTime(now);
      const storage = new Map<string, number>();
      mocks.setItem.mockImplementation(async (key: string, value: number) => {
        storage.set(key, value);
      });
      mocks.getItem.mockImplementation(async (key: string) => storage.get(key));
      const fetchMock = vi.fn().mockImplementation(
        async () =>
          new Response(null, {
            status: 429,
            headers: header ? { "Retry-After": header } : {},
          }),
      );
      vi.stubGlobal("fetch", fetchMock);
      await expect(startJumpseatCommand()).rejects.toThrow("Too many");
      expect(fetchMock.mock.calls[0][1].headers["User-Agent"]).toBe(
        "Jumpseat-Raycast",
      );
      vi.setSystemTime(now + seconds * 1000 - 1);
      await expect(reconnectJumpseat()).rejects.toThrow("Too many");
      expect(fetchMock).toHaveBeenCalledOnce();
      vi.setSystemTime(now + seconds * 1000);
      await expect(startJumpseatCommand()).rejects.toThrow("Too many");
      expect(fetchMock).toHaveBeenCalledTimes(2);
      expect(mocks.authorizationRequest).not.toHaveBeenCalled();
    },
  );

  it.each(["0", "Mon, 31 Dec 2029 23:59:59 GMT"])(
    "permits immediate manual retry without an automatic retry for %s",
    async (header) => {
      vi.useFakeTimers({ toFake: ["Date"] });
      vi.setSystemTime(Date.parse("2030-01-01T00:00:00Z"));
      let deadline: number | undefined;
      mocks.getItem.mockImplementation(async (key: string) =>
        key.startsWith("jumpseat-discovery-retry:") ? deadline : undefined,
      );
      mocks.setItem.mockImplementation(async (_key: string, value: number) => {
        deadline = value;
      });
      const fetchMock = vi.fn().mockImplementation(
        async () =>
          new Response(null, {
            status: 429,
            headers: { "Retry-After": header },
          }),
      );
      vi.stubGlobal("fetch", fetchMock);
      await expect(startJumpseatCommand()).rejects.toThrow("Please try again.");
      expect(fetchMock).toHaveBeenCalledOnce();
      await expect(startJumpseatCommand()).rejects.toThrow("Please try again.");
      expect(fetchMock).toHaveBeenCalledTimes(2);
      expect(mocks.authorizationRequest).not.toHaveBeenCalled();
    },
  );

  it("recovers from a malformed deadline stored by an older version", async () => {
    mocks.getItem.mockResolvedValue(Date.parse("2045-01-01T00:00:00Z"));
    const fetchMock = vi
      .fn()
      .mockResolvedValue(new Response(null, { status: 429 }));
    vi.stubGlobal("fetch", fetchMock);
    await expect(startJumpseatCommand()).rejects.toThrow("Too many");
    expect(fetchMock).toHaveBeenCalledOnce();
    expect(mocks.setItem.mock.calls[0][1]).toBeLessThanOrEqual(
      Date.now() + 60_000,
    );
  });

  it.each(["10", "0"])(
    "keeps the longer shared deadline when a concurrent 429 returns %s seconds last",
    async (shorter) => {
      const storage = new Map<string, number>();
      mocks.getItem.mockImplementation(async (key: string) => storage.get(key));
      mocks.setItem.mockImplementation(async (key: string, value: number) => {
        storage.set(key, value);
      });
      const pending: ((response: Response) => void)[] = [];
      const fetchMock = vi.fn(
        () => new Promise<Response>((resolve) => pending.push(resolve)),
      );
      vi.stubGlobal("fetch", fetchMock);
      const first = expect(startJumpseatCommand()).rejects.toThrow("Too many");
      await vi.waitFor(() => expect(pending).toHaveLength(1));
      const second = expect(reconnectJumpseat()).rejects.toThrow("Too many");
      await vi.waitFor(() => expect(pending).toHaveLength(2));
      const limited = (delay: string) =>
        new Response(null, { status: 429, headers: { "Retry-After": delay } });
      pending[0](limited("120"));
      await first;
      const saved = [...storage.values()][0];
      expect(saved).toBeGreaterThan(Date.now() + 110_000);
      pending[1](limited(shorter));
      await second;
      expect([...storage.values()]).toEqual([saved]);
      await expect(startJumpseatCommand()).rejects.toThrow("Too many");
      expect(fetchMock).toHaveBeenCalledTimes(2);
    },
  );

  it("uses the released login flow after discovery returns 404", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(new Response(null, { status: 404 }))
      .mockResolvedValueOnce(
        Response.json({
          access_token: "access",
          refresh_token: "refresh",
          token_type: "Bearer",
          expires_in: 3600,
          scope: "flights:upcoming:read",
        }),
      );
    vi.stubGlobal("fetch", fetchMock);

    await expect(startJumpseatCommand()).resolves.toBeUndefined();
    expect(mocks.authorizationRequest).toHaveBeenCalledWith(
      expect.objectContaining({
        endpoint: "https://app.withjumpseat.com/connect/raycast",
      }),
    );
    expect(String(fetchMock.mock.calls[1][0])).toBe(
      "https://api.withjumpseat.com/api/v1/auth/oauth/token",
    );
    expect(mocks.setItem).toHaveBeenCalledWith(
      "jumpseat-auth-protocol",
      "legacy",
    );
  });

  it.each([
    [
      "server error",
      () => Promise.resolve(new Response(null, { status: 503 })),
    ],
    ["malformed document", () => Promise.resolve(new Response("not JSON"))],
    [
      "incorrect issuer",
      () => Promise.resolve(Response.json({ issuer: "https://other.example" })),
    ],
    ["network error", () => Promise.reject(new TypeError("offline"))],
  ])(
    "asks the user to retry after a discovery %s",
    async (_reason, discovery) => {
      const fetchMock = vi.fn().mockImplementation(discovery);
      vi.stubGlobal("fetch", fetchMock);

      await expect(startJumpseatCommand()).rejects.toThrow(
        "Please try again shortly.",
      );
      expect(fetchMock).toHaveBeenCalledOnce();
      expect(mocks.authorizationRequest).not.toHaveBeenCalled();
      expect(mocks.setTokens).not.toHaveBeenCalled();
    },
  );

  it("accepts a central token response without scope", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        Response.json({
          issuer: "https://auth.withjumpseat.com",
          authorization_endpoint:
            "https://auth.withjumpseat.com/oauth/authorize",
          token_endpoint: "https://auth.withjumpseat.com/oauth/token",
        }),
      )
      .mockResolvedValueOnce(
        Response.json({
          access_token: "central-access",
          refresh_token: "central-refresh",
          token_type: "Bearer",
          expires_in: 3600,
        }),
      );
    vi.stubGlobal("fetch", fetchMock);

    await expect(startJumpseatCommand()).resolves.toBeUndefined();
    expect(mocks.authorizationRequest).toHaveBeenCalledWith(
      expect.objectContaining({
        endpoint: "https://auth.withjumpseat.com/oauth/authorize",
      }),
    );
    expect(mocks.setTokens).toHaveBeenCalledWith({
      access_token: "central-access",
      refresh_token: "central-refresh",
      expires_in: 3600,
      scope: "flights:upcoming:read flights:past:read",
    });
    expect(mocks.setItem).toHaveBeenCalledWith(
      "jumpseat-auth-protocol",
      "central",
    );
  });
});

describe("clearJumpseatAuthorization", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.getTokens.mockResolvedValue(undefined);
    mocks.getItem.mockResolvedValue(undefined);
    mocks.removeTokens.mockResolvedValue(undefined);
    mocks.removeItem.mockResolvedValue(undefined);
    mocks.setItem.mockResolvedValue(undefined);
    mocks.setTokens.mockResolvedValue(undefined);
    mocks.getConfiguration.mockReturnValue({
      apiBaseUrl: "https://api.withjumpseat.com",
      webBaseUrl: "https://app.withjumpseat.com",
      authBaseUrl: "https://auth.withjumpseat.com",
    });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("deletes local credentials even when revocation metadata cannot be read", async () => {
    mocks.getItem.mockRejectedValue(new Error("storage read failed"));

    await expect(clearJumpseatAuthorization()).resolves.toBeUndefined();

    expect(mocks.removeTokens).toHaveBeenCalledOnce();
    expect(mocks.removeItem).toHaveBeenCalledTimes(4);
    expect(mocks.removeItem).toHaveBeenCalledWith("jumpseat-client-install-id");
  });

  it("reports a local token deletion failure after starting every cleanup", async () => {
    mocks.removeTokens.mockRejectedValue(new Error("token deletion failed"));

    await expect(clearJumpseatAuthorization()).rejects.toThrow(
      "token deletion failed",
    );

    expect(mocks.removeItem).toHaveBeenCalledTimes(4);
  });

  it("refreshes a central grant at its persisted trusted issuer", async () => {
    mocks.getTokens.mockResolvedValue({ refreshToken: "persisted-refresh" });
    mocks.getItem.mockImplementation((key: string) => {
      const values: Record<string, string | undefined> = {
        "jumpseat-auth-configuration": "https://api.withjumpseat.com",
        "jumpseat-auth-protocol": "central",
        "jumpseat-auth-issuer": "https://auth.withjumpseat.com",
      };
      return Promise.resolve(values[key]);
    });
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: () =>
        Promise.resolve({
          access_token: "refreshed-access",
          refresh_token: "refreshed-refresh",
          token_type: "Bearer",
          expires_in: 3600,
        }),
    });
    vi.stubGlobal("fetch", fetchMock);

    await expect(
      refreshJumpseatAccessToken({
        apiBaseUrl: "https://api.withjumpseat.com",
        webBaseUrl: "https://app.withjumpseat.com",
        authBaseUrl: "https://auth-next.withjumpseat.com",
      }),
    ).resolves.toBe("refreshed-access");

    expect(fetchMock).toHaveBeenCalledWith(
      new URL("https://auth.withjumpseat.com/oauth/token"),
      expect.objectContaining({ method: "POST" }),
    );
  });

  it("best-effort revokes a central grant at its persisted trusted issuer", async () => {
    mocks.getConfiguration.mockReturnValue({
      apiBaseUrl: "https://api.withjumpseat.com",
      webBaseUrl: "https://app.withjumpseat.com",
      authBaseUrl: "https://auth-next.withjumpseat.com",
    });
    mocks.getTokens.mockResolvedValue({ refreshToken: "persisted-refresh" });
    mocks.getItem.mockImplementation((key: string) => {
      const values: Record<string, string | undefined> = {
        "jumpseat-auth-configuration": "https://api.withjumpseat.com",
        "jumpseat-auth-protocol": "central",
        "jumpseat-auth-issuer": "https://auth.withjumpseat.com",
      };
      return Promise.resolve(values[key]);
    });
    const fetchMock = vi.fn().mockResolvedValue({ ok: true });
    vi.stubGlobal("fetch", fetchMock);

    await expect(clearJumpseatAuthorization()).resolves.toBeUndefined();

    expect(fetchMock).toHaveBeenCalledWith(
      new URL("https://auth.withjumpseat.com/oauth/revoke"),
      expect.objectContaining({ method: "POST" }),
    );
    expect(mocks.removeTokens).toHaveBeenCalledOnce();
  });
});

describe.each(["central", "legacy"])("%s refresh failures", (protocol) => {
  beforeEach(() => {
    vi.resetAllMocks();
    mocks.getConfiguration.mockReturnValue({
      apiBaseUrl: "https://api.withjumpseat.com",
      webBaseUrl: "https://app.withjumpseat.com",
      authBaseUrl: "https://auth.withjumpseat.com",
    });
    mocks.getTokens.mockResolvedValue({ refreshToken: "stored-refresh" });
    mocks.getItem.mockImplementation(
      async (key: string) =>
        ({
          "jumpseat-auth-configuration":
            protocol === "legacy"
              ? "https://api.withjumpseat.com\nhttps://app.withjumpseat.com"
              : "https://api.withjumpseat.com",
          "jumpseat-auth-protocol": protocol,
          "jumpseat-auth-issuer":
            protocol === "central"
              ? "https://auth.withjumpseat.com"
              : undefined,
          "jumpseat-client-install-id": "test-install",
        })[key],
    );
  });

  afterEach(() => vi.unstubAllGlobals());

  it.each([
    [400, { error: "invalid_request" }],
    [403, { error: "forbidden" }],
    [429, { error: "rate_limited" }],
    [429, { error: "invalid_grant" }],
    [500, { error: "invalid_grant" }],
    [502, "Bad gateway"],
    [503, { error: "unavailable" }],
  ])("keeps credentials after HTTP %s", async (status, body) => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        new Response(typeof body === "string" ? body : JSON.stringify(body), {
          status,
        }),
      ),
    );
    await expect(refreshJumpseatAccessToken()).rejects.toThrow();
    expect(mocks.removeTokens).not.toHaveBeenCalled();
    expect(mocks.removeItem).not.toHaveBeenCalled();
    expect(mocks.setTokens).not.toHaveBeenCalled();
    expect(mocks.clearCache).not.toHaveBeenCalled();
  });

  it("handles an unstructured 401 according to the issuing protocol", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(new Response("Unauthorized", { status: 401 })),
    );
    await expect(refreshJumpseatAccessToken()).rejects.toThrow(
      protocol === "legacy"
        ? "session has expired"
        : "Please try again shortly.",
    );
    expect(mocks.removeTokens).toHaveBeenCalledTimes(
      protocol === "legacy" ? 1 : 0,
    );
  });

  it("never displays server-provided refresh errors containing credentials", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        new Response(
          JSON.stringify({
            error: "invalid_client",
            message: "stored-refresh",
          }),
          { status: 400 },
        ),
      ),
    );
    await expect(refreshJumpseatAccessToken()).rejects.toThrow(
      "Please try again shortly.",
    );
    expect(mocks.removeTokens).not.toHaveBeenCalled();
  });

  it.each([
    [401, { error: "invalid_grant" }],
    [400, { error: "invalid_grant" }],
    [400, { code: "invalid_grant" }],
  ])("clears rejected credentials after HTTP %s", async (status, body) => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        new Response(typeof body === "string" ? body : JSON.stringify(body), {
          status,
        }),
      ),
    );
    await expect(refreshJumpseatAccessToken()).rejects.toThrow();
    expect(mocks.removeTokens).toHaveBeenCalledOnce();
    expect(mocks.removeItem).toHaveBeenCalledTimes(4);
    expect(mocks.clearCache).toHaveBeenCalledOnce();
  });

  it.each([
    new TypeError("offline"),
    new DOMException("timeout", "TimeoutError"),
  ])("preserves credentials after a network failure", async (error) => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(error));
    await expect(refreshJumpseatAccessToken()).rejects.toThrow(
      "Please try again shortly.",
    );
    expect(mocks.removeTokens).not.toHaveBeenCalled();
    expect(mocks.removeItem).not.toHaveBeenCalled();
  });

  it.each(["not JSON", JSON.stringify({ access_token: "incomplete" })])(
    "preserves credentials after a malformed successful response",
    async (body) => {
      vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(body)));
      await expect(refreshJumpseatAccessToken()).rejects.toThrow(
        "Please try again shortly.",
      );
      expect(mocks.removeTokens).not.toHaveBeenCalled();
      expect(mocks.setTokens).not.toHaveBeenCalled();
    },
  );

  it("keeps a grant stored by reconnect while the refresh was in flight", async () => {
    mocks.getTokens
      .mockResolvedValueOnce({ refreshToken: "stored-refresh" })
      .mockResolvedValue({
        accessToken: "reconnected-access",
        refreshToken: "reconnected-refresh",
      });
    const fetchMock = vi.fn<typeof fetch>(async (input) =>
      String(input).endsWith("/refresh") || String(input).endsWith("/token")
        ? Response.json({
            access_token: "rotated-access",
            refresh_token: "rotated-refresh",
            token_type: "Bearer",
            expires_in: 3600,
          })
        : new Response(null, { status: 200 }),
    );
    vi.stubGlobal("fetch", fetchMock);

    await expect(refreshJumpseatAccessToken()).resolves.toBe(
      "reconnected-access",
    );
    expect(mocks.setTokens).not.toHaveBeenCalled();
    const revoke = fetchMock.mock.calls.find(([url]) =>
      /\/(oauth\/revoke|auth\/logout)$/.test(String(url)),
    );
    expect(String(revoke?.[1]?.body)).toContain("rotated-refresh");
  });

  it("keeps rotated tokens a concurrent refresh already stored", async () => {
    mocks.getTokens
      .mockResolvedValueOnce({ refreshToken: "stored-refresh" })
      .mockResolvedValue({
        accessToken: "rotated-access",
        refreshToken: "rotated-refresh",
      });
    const fetchMock = vi.fn<typeof fetch>(async () =>
      Response.json({
        access_token: "rotated-access",
        refresh_token: "rotated-refresh",
        token_type: "Bearer",
        expires_in: 3600,
      }),
    );
    vi.stubGlobal("fetch", fetchMock);

    await expect(refreshJumpseatAccessToken()).resolves.toBe("rotated-access");
    expect(fetchMock).toHaveBeenCalledOnce();
    expect(mocks.setTokens).not.toHaveBeenCalled();
  });

  it("can retry a transient failure and persist rotated tokens", async () => {
    // A grant made before past flights keeps its upcoming-only scope.
    mocks.getTokens.mockResolvedValue({
      refreshToken: "stored-refresh",
      scope: "flights:upcoming:read",
    });
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(new Response("Unavailable", { status: 503 }))
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            access_token: "rotated-access",
            refresh_token: "rotated-refresh",
            token_type: "Bearer",
            expires_in: 3600,
          }),
        ),
      );
    vi.stubGlobal("fetch", fetchMock);
    await expect(refreshJumpseatAccessToken()).rejects.toThrow();
    await expect(refreshJumpseatAccessToken()).resolves.toBe("rotated-access");
    expect(mocks.removeTokens).not.toHaveBeenCalled();
    expect(mocks.setTokens).toHaveBeenCalledWith({
      accessToken: "rotated-access",
      refreshToken: "rotated-refresh",
      expiresIn: 3600,
      scope: "flights:upcoming:read",
    });
  });
});

describe("reconnectJumpseat", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    mocks.getConfiguration.mockReturnValue({
      apiBaseUrl: "https://api.withjumpseat.com",
      webBaseUrl: "https://app.withjumpseat.com",
      authBaseUrl: "https://auth.withjumpseat.com",
    });
    mocks.getTokens.mockResolvedValue({ refreshToken: "old-refresh" });
    mocks.getItem.mockImplementation(
      async (key: string) =>
        ({
          "jumpseat-auth-configuration": "https://api.withjumpseat.com",
          "jumpseat-auth-protocol": "central",
          "jumpseat-auth-issuer": "https://auth.withjumpseat.com",
        })[key],
    );
    mocks.setTokens.mockResolvedValue(undefined);
    mocks.setItem.mockResolvedValue(undefined);
    mocks.authorizationRequest.mockResolvedValue({
      redirectURI: "https://raycast.com/callback",
      codeVerifier: "verifier",
    });
  });

  afterEach(() => vi.unstubAllGlobals());

  function stubAuthorityFetch() {
    const fetchMock = vi.fn<typeof fetch>(async (input) => {
      const url = String(input);
      if (url.endsWith("/.well-known/oauth-authorization-server")) {
        return Response.json({
          issuer: "https://auth.withjumpseat.com",
          authorization_endpoint:
            "https://auth.withjumpseat.com/oauth/authorize",
          token_endpoint: "https://auth.withjumpseat.com/oauth/token",
        });
      }
      if (url.endsWith("/oauth/token")) {
        return Response.json({
          access_token: "new-access",
          refresh_token: "new-refresh",
          token_type: "Bearer",
          expires_in: 3600,
        });
      }
      return new Response(null, { status: 200 });
    });
    vi.stubGlobal("fetch", fetchMock);
    return fetchMock;
  }

  it("keeps the current connection when sign-in is cancelled", async () => {
    const fetchMock = stubAuthorityFetch();
    mocks.authorize.mockRejectedValue(new Error("cancelled"));

    await expect(reconnectJumpseat()).rejects.toThrow("cancelled");
    expect(mocks.removeTokens).not.toHaveBeenCalled();
    expect(mocks.setTokens).not.toHaveBeenCalled();
    expect(
      fetchMock.mock.calls.some(([url]) => String(url).endsWith("/revoke")),
    ).toBe(false);
  });

  it("revokes the old grant only after storing the new one", async () => {
    const fetchMock = stubAuthorityFetch();
    mocks.authorize.mockResolvedValue({ authorizationCode: "code" });

    await reconnectJumpseat();

    expect(mocks.setTokens).toHaveBeenCalledWith(
      expect.objectContaining({ refresh_token: "new-refresh" }),
    );
    const revoke = fetchMock.mock.calls.find(([url]) =>
      String(url).endsWith("/oauth/revoke"),
    );
    expect(String(revoke?.[1]?.body)).toContain("token=old-refresh");
    expect(mocks.setTokens.mock.invocationCallOrder[0]).toBeLessThan(
      fetchMock.mock.invocationCallOrder[
        fetchMock.mock.calls.indexOf(revoke!)
      ]!,
    );
    expect(mocks.removeTokens).not.toHaveBeenCalled();
  });
});
