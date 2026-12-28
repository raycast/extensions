// Exercise the real Gmail SDK and parsing, replacing only Raycast and the HTTP transport.
import sdkFetch, { Response as GmailResponse } from "node-fetch";
import { GmailSession } from "./gmail-session";
import { resultsFor, selectedResult, sourceLabel } from "./results";
import { Preferences } from "./types";

const mockLogins = new Map<string, { accessToken: string; refreshToken?: string; isExpired: () => boolean }>();
const mockStorage = new Map<string, string>();
const mockAuthorize = jest.fn();
const mockPreferences = jest.fn((): Partial<Preferences> => ({}));
const mockRequest = jest.fn(() => ({ codeVerifier: "sample-proof", redirectURI: "com.raycast:/oauth" }));

jest.mock(
  "@raycast/api",
  () => ({
    Icon: {},
    getPreferenceValues: () => mockPreferences(),
    LocalStorage: {
      allItems: async () => Object.fromEntries(mockStorage),
      setItem: async (key: string, value: string) => mockStorage.set(key, value),
      removeItem: async (key: string) => mockStorage.delete(key),
    },
    OAuth: {
      RedirectMethod: { AppURI: "appURI" },
      PKCEClient: class {
        constructor(private settings: { providerId: string }) {}
        authorizationRequest = mockRequest;
        authorize = mockAuthorize;
        async getTokens() {
          return mockLogins.get(this.settings.providerId);
        }
        async setTokens(value: { access_token: string; refresh_token: string }) {
          mockLogins.set(this.settings.providerId, {
            accessToken: value.access_token,
            refreshToken: value.refresh_token,
            isExpired: () => false,
          });
        }
        async removeTokens() {
          mockLogins.delete(this.settings.providerId);
        }
      },
    },
  }),
  { virtual: true }
);
jest.mock("node-fetch", () => jest.fn());

const { Response: MockResponse } = jest.requireActual<typeof import("node-fetch")>("node-fetch");
// The Gmail SDK uses node-fetch internally. OAuth uses Node's built-in fetch.
const transport = jest.mocked(sdkFetch);
let tokenRequest: jest.SpiedFunction<typeof fetch>;
const tokenResponse = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
const json = (body: unknown, status = 200) =>
  new MockResponse(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
const prefs: Preferences = {
  enabledSources: "both",
  emailSource: "gmail",
  gmailClientId: "sample-client",
  lookBackAmount: "10",
  lookBackUnit: "MINUTES",
  ignoreRead: true,
  defaultSource: "all",
  enableVerificationLinks: true,
};
const now = Date.parse("2026-12-01T12:00:00Z");
let session: GmailSession;
let time: number;
let choose: string;
let server: (user: string, url: URL) => GmailResponse | Promise<GmailResponse>;
const message = (text: string, age = 1000) =>
  json({
    internalDate: String(now - age),
    payload: { mimeType: "text/plain", body: { data: Buffer.from(text).toString("base64") } },
  });
const settle = () => new Promise<void>((resolve) => setImmediate(resolve));
const advance = async (ms = 3000) => {
  time += ms;
  session.tick();
  await settle();
};
function seed(user: string, expired = false, id = user) {
  mockLogins.set(id, { accessToken: user, refreshToken: "refresh-" + user, isExpired: () => expired });
  if (id !== "google") mockStorage.set("gmail-account:" + id, user + "@gmail.com");
}

beforeEach(() => {
  mockLogins.clear();
  mockStorage.clear();
  jest.clearAllMocks();
  mockPreferences.mockReturnValue({});
  time = now;
  jest.spyOn(Date, "now").mockImplementation(() => time);
  session = new GmailSession(prefs);
  choose = "alice";
  mockAuthorize.mockResolvedValue({ authorizationCode: "sample" });
  server = (user, url) =>
    url.pathname.endsWith("/messages")
      ? json({ messages: [{ id: "same-id" }] })
      : message("Your code is " + (user === "alice" ? "123456" : "456789"), user === "alice" ? 2000 : 1000);
  tokenRequest = jest
    .spyOn(globalThis, "fetch")
    .mockImplementation(async () => tokenResponse({ access_token: choose, refresh_token: "refresh-" + choose }));
  transport.mockImplementation(async (input, options) => {
    const url = new URL(String(input));
    const headers = options?.headers as Record<string, string>;
    const user = (headers.Authorization || headers.authorization).replace("Bearer ", "");
    if (url.pathname.endsWith("/profile")) return json({ emailAddress: user + "@gmail.com" });
    return server(user, url);
  });
});
afterEach(() => {
  session.stop();
  jest.restoreAllMocks();
});

test("Google token requests use global fetch with a deadline and no redirects", async () => {
  tokenRequest.mockRejectedValueOnce(new Error("offline"));
  await session.start();
  await expect(session.connect()).rejects.toThrow("offline");
  expect(tokenRequest).toHaveBeenCalledWith(
    "https://oauth2.googleapis.com/token",
    expect.objectContaining({ method: "POST", signal: expect.any(AbortSignal), redirect: "error" })
  );
});

test("three logins reuse one ID, keep tokens out of metadata and survive restart", async () => {
  await session.start();
  for (const user of ["alice", "bob", "chris"]) {
    choose = user;
    await session.connect();
    await settle();
  }
  expect(mockRequest).toHaveBeenCalledTimes(3);
  expect(mockRequest).toHaveBeenCalledWith(
    expect.objectContaining({
      clientId: "sample-client",
      extraParameters: { access_type: "offline", prompt: "select_account consent" },
    })
  );
  expect(String(tokenRequest.mock.calls[0][1]?.body)).toContain("code_verifier=sample-proof");
  expect([...mockStorage.values()]).toEqual(["alice@gmail.com", "bob@gmail.com", "chris@gmail.com"]);
  expect(mockLogins.size).toBe(3);
  session.stop();
  session = new GmailSession(prefs);
  await session.start();
  await settle();
  const { messages } = session.getSnapshot();
  expect(messages).toHaveLength(3);
  expect(new Set(messages.map((m) => m.guid)).size).toBe(3);
  expect(messages.map((m) => m.account)).toEqual([...mockStorage.values()]);
  expect(mockAuthorize).toHaveBeenCalledTimes(3);
});

test("saved logins load before offering setup and the session releases messages on stop", async () => {
  seed("alice");
  expect(session.getSnapshot().loading).toBe(true);
  const starting = session.start();
  expect(session.getSnapshot().loading).toBe(true);
  await starting;
  await settle();
  expect(session.getSnapshot().loading).toBe(false);
  expect(session.getSnapshot().messages).toHaveLength(1);
  const onChange = jest.fn();
  const unsubscribe = session.subscribe(onChange);
  await advance();
  expect(onChange).not.toHaveBeenCalled();
  unsubscribe();
  session.stop();
  expect(session.getSnapshot().messages).toEqual([]);
  expect([...mockStorage.values()]).toEqual(["alice@gmail.com"]);
  expect(mockLogins.size).toBe(1);
});

test("legacy login is adopted in place and Settings logout drops only that inbox", async () => {
  seed("alice", false, "google");
  seed("bob");
  await session.start();
  await settle();
  expect(session.getSnapshot().messages).toHaveLength(2);
  expect(mockStorage.get("gmail-account:google")).toBe("alice@gmail.com");
  mockLogins.delete("google");
  await advance();
  expect(session.getSnapshot().messages.map((m) => m.account)).toEqual(["bob@gmail.com"]);
  expect(mockAuthorize).not.toHaveBeenCalled();
});

test("cancel, duplicate and wrong reconnect never replace an account", async () => {
  seed("alice");
  seed("bob");
  await session.start();
  await settle();
  mockAuthorize.mockRejectedValueOnce(new Error("Cancelled"));
  await expect(session.connect()).rejects.toThrow("Cancelled");
  await expect(session.connect()).rejects.toThrow("already listed");
  await expect(session.connect({ id: "bob", email: "bob@gmail.com" })).rejects.toThrow("Choose bob");
  expect([...mockLogins.keys()]).toEqual(["alice", "bob"]);
  expect(mockLogins.get("bob")?.accessToken).toBe("bob");
  await session.remove("alice");
  expect([...mockStorage.values()]).toEqual(["bob@gmail.com"]);
  expect(session.getSnapshot().messages.map((m) => m.account)).toEqual(["bob@gmail.com"]);
});

test("a slow inbox does not stall other results or start overlapping reads", async () => {
  seed("alice");
  seed("bob");
  let finish!: (response: GmailResponse) => void;
  const slow = new Promise<GmailResponse>((resolve) => {
    finish = resolve;
  });
  server = (user, url) =>
    user === "alice"
      ? slow
      : url.pathname.endsWith("/messages")
      ? json({ messages: [{ id: "a" }] })
      : message("Your code is 123456");
  await session.start();
  await settle();
  expect(session.getSnapshot().messages.map((m) => m.account)).toEqual(["bob@gmail.com"]);
  await advance();
  expect(transport).toHaveBeenCalledTimes(4);
  finish(json({}));
  await settle();
  expect(session.getSnapshot().accounts.map((a) => a.status)).toEqual(["Connected", "Connected"]);
});

test("refresh rejection is isolated, offers reconnect and never pops up on a timer", async () => {
  seed("alice", true);
  seed("bob");
  tokenRequest.mockResolvedValueOnce(tokenResponse({ error: "invalid_grant" }, 400));
  await session.start();
  await settle();
  await advance(8000);
  expect(session.getSnapshot().accounts.map((a) => a.status)).toEqual(["Reconnect", "Connected"]);
  expect(session.getSnapshot().messages.map((m) => m.account)).toEqual(["bob@gmail.com"]);
  expect(mockAuthorize).not.toHaveBeenCalled();
  await session.connect({ id: "alice", email: "alice@gmail.com" });
  await settle();
  expect(session.getSnapshot().messages).toHaveLength(2);
});

test("a network error preserves the login and refresh token on retry", async () => {
  seed("alice", true);
  tokenRequest.mockRejectedValueOnce(new Error("offline"));
  await session.start();
  await settle();
  expect(session.getSnapshot().accounts[0].status).toBe("Retrying");
  tokenRequest.mockResolvedValueOnce(tokenResponse({ access_token: "renewed" }));
  await advance(6000);
  expect(mockLogins.get("alice")?.refreshToken).toBe("refresh-alice");
  expect(session.getSnapshot().accounts[0].status).toBe("Connected");
  expect(mockAuthorize).not.toHaveBeenCalled();
});

test("IDs are rechecked, bodies read once, late messages included, stale matches expired", async () => {
  seed("alice");
  let ids = ["code", "other"];
  const requests: string[] = [];
  server = (_, url) => {
    if (url.pathname.endsWith("/messages")) {
      expect(url.searchParams.get("maxResults")).toBe("50");
      expect(url.searchParams.get("q")).toContain(" is:unread");
      return json({ messages: ids.map((id) => ({ id })) });
    }
    const id = url.pathname.split("/").pop() || "";
    requests.push(id);
    if (id === "other") return message("No digits in this message.");
    return message("Login code: 654321", id === "late" ? 20000 : 1000);
  };
  await session.start();
  await settle();
  await advance();
  ids.push("late");
  await advance();
  expect(requests.sort()).toEqual(["code", "late", "other"]);
  expect(session.getSnapshot().messages).toHaveLength(2);
  ids = ["late"];
  await advance();
  expect(session.getSnapshot().messages).toHaveLength(1);
  server = () => json({}, 429);
  await advance(610000);
  expect(session.getSnapshot().messages).toHaveLength(0);
});

test.each([
  ["forbidden", "Connected"],
  ["", "Connected"],
  ["messageUnavailable", "Connected"],
  ["rateLimitExceeded", "Retrying"],
  ["accessNotConfigured", "Check settings"],
  ["userRateLimitExceeded", "Retrying"],
  ["insufficientPermissions", "Reconnect"],
])("a 403 for %s only stops later batches for an inbox-wide failure", async (reason, status) => {
  seed("alice");
  const ids = ["a", "blocked", "b", "later"];
  const requests: string[] = [];
  server = (_, url) => {
    if (url.pathname.endsWith("/messages")) return json({ messages: ids.map((id) => ({ id })) });
    const id = url.pathname.split("/").pop() || "";
    requests.push(id);
    if (id === "blocked") return json(reason ? { error: { errors: [{ reason }] } } : {}, 403);
    return message(id === "later" ? "Login code: 654321" : "No code here");
  };
  await session.start();
  await settle();
  if (status === "Connected") {
    expect(session.getSnapshot().messages.map((m) => m.guid)).toEqual(["alice:later"]);
    await advance();
    expect(requests.filter((id) => id === "blocked")).toHaveLength(reason === "forbidden" ? 1 : 2);
  } else {
    expect(requests).not.toContain("later");
  }
  expect(session.getSnapshot().accounts[0].status).toBe(status);
});

test("a failed detail is retried without rereading successful ones", async () => {
  seed("alice");
  const read = jest
    .fn()
    .mockResolvedValueOnce(json({}, 503))
    .mockImplementation(() => message("code: 123456"));
  server = (_, url) => (url.pathname.endsWith("/messages") ? json({ messages: [{ id: "a" }, { id: "b" }] }) : read());
  await session.start();
  await settle();
  expect(session.getSnapshot().messages).toHaveLength(1);
  await advance(9000);
  expect(read).toHaveBeenCalledTimes(3);
  expect(session.getSnapshot().messages).toHaveLength(2);
});

test("newest result wins initially and manual selection survives a late reply", async () => {
  seed("alice");
  seed("bob");
  await session.start();
  await settle();
  const results = resultsFor(session.getSnapshot().messages, true);
  expect(selectedResult(results)).toBe("email-bob:same-id");
  expect(selectedResult(results, "email-alice:same-id")).toBe("email-alice:same-id");
  expect(selectedResult(resultsFor([], true), "email-alice:same-id")).toBeUndefined();
});

test("no ID or Gmail disabled means no network and no browser", async () => {
  seed("alice");
  for (const p of [
    { ...prefs, gmailClientId: "" },
    { ...prefs, enabledSources: "imessage" as const },
  ]) {
    session = new GmailSession(p);
    await session.start();
    await advance();
    session.stop();
  }
  expect(transport).not.toHaveBeenCalled();
  expect(tokenRequest).not.toHaveBeenCalled();
  expect(mockAuthorize).not.toHaveBeenCalled();
});

test("an empty first read recovers from Settings before showing setup", async () => {
  seed("alice");
  session = new GmailSession({ ...prefs, gmailClientId: undefined });
  mockPreferences.mockReturnValue(prefs);
  await session.start();
  await settle();
  expect(session.getSnapshot().accounts[0].email).toBe("alice@gmail.com");
  expect(mockAuthorize).not.toHaveBeenCalled();
  await advance();
  expect(mockPreferences).toHaveBeenCalledTimes(1);
});

test("setup can pick up a saved ID later without a second store or automatic sign-in", async () => {
  session = new GmailSession({ ...prefs, gmailClientId: "" });
  await session.start();
  expect(session.getSnapshot()).toMatchObject({ hasClientId: false, loading: false });
  const changes = jest.fn();
  session.subscribe(changes);
  mockPreferences.mockReturnValue({ gmailClientId: "  " });
  await advance();
  expect(changes).not.toHaveBeenCalled();
  mockPreferences.mockReturnValue({ gmailClientId: "  sample-client  " });
  await advance();
  expect(session.getSnapshot()).toMatchObject({ hasClientId: true, loading: false });
  expect(changes).toHaveBeenCalled();
  expect(mockStorage.size).toBe(0);
  expect(mockAuthorize).not.toHaveBeenCalled();
  expect(transport).not.toHaveBeenCalled();
  expect(tokenRequest).not.toHaveBeenCalled();
  await session.connect();
  expect(mockRequest).toHaveBeenCalledWith(expect.objectContaining({ clientId: "sample-client" }));
});

test("a 401 gets a single silent refresh before asking the user to reconnect", async () => {
  seed("alice");
  server = () => json({ error: { message: "Unauthorized" } }, 401);
  await session.start();
  await settle();
  await advance(12000);
  expect(transport).toHaveBeenCalledTimes(2);
  expect(tokenRequest).toHaveBeenCalledTimes(1);
  expect(session.getSnapshot().accounts[0].status).toBe("Reconnect");
  expect(mockAuthorize).not.toHaveBeenCalled();
});

test("a login removed while refresh is in flight stays logged out", async () => {
  seed("alice", true);
  let finish!: (response: Response) => void;
  tokenRequest.mockImplementationOnce(
    () =>
      new Promise<Response>((resolve) => {
        finish = resolve;
      })
  );
  await session.start();
  await settle();
  mockLogins.clear();
  finish(tokenResponse({ access_token: "late" }));
  await settle();
  expect(mockLogins.size).toBe(0);
  expect(mockStorage.size).toBe(0);
  expect(session.getSnapshot().accounts).toEqual([]);
});

test("only multi-inbox Gmail results include the receiving address in Source", () => {
  const gmail = { source: "email" as const, account: "studio@example.com" };
  expect(sourceLabel(gmail, true)).toBe("studio@example.com");
  expect(sourceLabel(gmail, false)).toBe("Email");
  expect(sourceLabel({ source: "email" }, false)).toBe("Email");
  expect(sourceLabel({ source: "imessage" }, true)).toBe("iMessage");
});

test("links preserve inbox identity and never replace a code on the same email", async () => {
  seed("alice");
  server = (_, url) =>
    url.pathname.endsWith("/messages")
      ? json({ messages: [{ id: "both" }] })
      : message(
          "Your code is 738204. Please verify your email address by clicking on the link below:\nhttps://example.com/verify?token=abcdef123456"
        );
  await session.start();
  await settle();
  const { messages } = session.getSnapshot();
  const results = resultsFor(messages, true);
  expect(results.links[0].account).toBe("alice@gmail.com");
  expect(results.codes[0].code).toBe("738204");
  expect(selectedResult(results)).toBe("email-alice:both");
  expect(resultsFor(messages, false).links).toHaveLength(0);
  await session.remove("alice");
  expect(resultsFor(session.getSnapshot().messages, true)).toEqual({ links: [], codes: [] });
});

test("email search matches the displayed link domain, not hidden URL parameters", async () => {
  seed("alice");
  server = (_, url) =>
    url.pathname.endsWith("/messages")
      ? json({ messages: [{ id: "link" }] })
      : message("Verify your email: https://accounts.example.org/verify?token=hidden123");
  await session.start();
  await settle();
  const { messages } = session.getSnapshot();
  expect(messages[0].displayText).not.toContain("example.org");
  expect(resultsFor(messages, true, "hidden123").links).toHaveLength(0);
  expect(resultsFor(messages, true, "EXAMPLE.ORG").links).toHaveLength(1);
  expect(resultsFor(messages, true, "alice").links).toHaveLength(1);
  expect(resultsFor(messages, false, "example.org").links).toHaveLength(0);
});

test("more than four accounts get a fair turn on the next tick", async () => {
  for (let i = 0; i < 7; i++) seed("inbox" + i);
  await session.start();
  await settle();
  expect(session.getSnapshot().messages.length).toBe(4);
  await advance(1000);
  expect(session.getSnapshot().messages.length).toBe(7);
  expect(mockAuthorize).not.toHaveBeenCalled();
});
