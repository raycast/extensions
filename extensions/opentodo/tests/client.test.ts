import { describe, expect, it, vi } from "vitest";
import { connect, serverOrigin, taskURL, type Settings } from "../src/client";

const response = (data: unknown, status = 200) =>
  Response.json(data, { status });
const me = {
  user: { id: "local-user" },
  auth: { scope: "full" },
  encryption: { enabled: false },
};
const direct: Settings = {
  server: "https://todo.example.test",
  token: "opentodo-test",
};
const token = vi.fn(async () => "test-access-jwt");

describe("connection", () => {
  it.each([
    "https://todo.example.test",
    "https://todo.example.ts.net:8443",
    "http://127.0.0.1:8080",
    "http://[::1]:8080",
  ])("accepts %s", (v) => expect(serverOrigin(v + "/")).toBe(v));
  it.each([
    "http://public.test",
    "ftp://localhost",
    "https://u:p@todo.test",
    "https://todo.test/other",
    "https://todo.test/?token=oops",
    "https://todo.test/#x",
    "",
  ])("rejects %s", (v) => expect(() => serverOrigin(v)).toThrow());
  it.each(["direct", "browser", "service"] as const)(
    "sends only the configured credentials in %s mode",
    async (access) => {
      const fetcher = vi.fn<typeof fetch>(async () => response({ tasks: [] }));
      const cached = vi.fn(async () => "test-jwt");
      const api = await connect(
        { ...direct, access, clientId: "id", clientSecret: "secret" },
        cached,
        fetcher,
      );
      await api.tasks();
      const [url, options] = fetcher.mock.calls[0];
      const headers = new Headers(options?.headers);
      expect(url).toBe(direct.server + "/api/v1/tasks");
      expect(options).toMatchObject({
        redirect: "manual",
        credentials: "omit",
      });
      expect(headers.get("authorization")).toBe("Bearer opentodo-test");
      expect(headers.get("cf-access-client-id")).toBe(
        access === "service" ? "id" : null,
      );
      expect(headers.get("cf-access-client-secret")).toBe(
        access === "service" ? "secret" : null,
      );
      expect(headers.get("cf-access-token")).toBe(
        access === "browser" ? "test-jwt" : null,
      );
      expect(cached).toHaveBeenCalledTimes(access === "browser" ? 1 : 0);
    },
  );
  it("omits the OpenTodo bearer on the health probe", async () => {
    const fetcher = vi.fn<typeof fetch>(async () =>
      response({ status: "ok", version: "v1" }),
    );
    const api = await connect(direct, token, fetcher);
    expect(await api.health()).toBe("v1");
    expect(
      new Headers(fetcher.mock.calls[0][1]?.headers).has("authorization"),
    ).toBe(false);
  });
  it("rejects partial service-token credentials", async () => {
    await expect(
      connect({ ...direct, access: "service", clientId: "id" }, token),
    ).rejects.toThrow("both Cloudflare");
  });
  it.each([
    [
      302,
      { location: "https://team.cloudflareaccess.com/login" },
      "requires sign-in",
    ],
    [307, { location: "https://other.example.test" }, "redirected"],
    [200, { "content-type": "text/html", "cf-ray": "test" }, "access page"],
    [403, { "cf-mitigated": "challenge" }, "browser challenge"],
    [530, { "cf-ray": "test" }, "cannot reach"],
    [524, {}, "timed out"],
    [401, {}, "rejected the API token"],
    [429, {}, "rate limiting"],
  ] as const)(
    "handles HTTP %s without following the challenge or replaying writes",
    async (status, headers, expected) => {
      const fetcher = vi.fn<typeof fetch>(
        async () =>
          new Response(null, { status, headers: headers as HeadersInit }),
      );
      const api = await connect(direct, token, fetcher);
      await expect(api.tasks()).rejects.toThrow(expected);
      expect(fetcher).toHaveBeenCalledTimes(1);
    },
  );
  it("distinguishes malformed task lists from an empty inbox", async () => {
    const api = await connect(direct, token, async () =>
      response({ items: [] }),
    );
    await expect(api.tasks()).rejects.toThrow("unexpected task list");
  });
});

describe("writes", () => {
  it("uses the supplied key on every attempt and requests default reminders for dated tasks", async () => {
    const fetcher = vi.fn<typeof fetch>(async (url) =>
      String(url).endsWith("/me")
        ? response(me)
        : response({ id: "created" }, 201),
    );
    const api = await connect(direct, token, fetcher);
    const draft = {
      title: "Example",
      priority: 4,
      due: { date: "2026-12-07" },
    };
    await api.create(draft, "same-key");
    await api.create(draft, "same-key");
    for (const [url, options] of fetcher.mock.calls.filter(
      ([, o]) => o?.method === "POST",
    )) {
      expect(url).toBe(direct.server + "/api/v1/tasks?default_reminder=true");
      expect(new Headers(options?.headers).get("idempotency-key")).toBe(
        "same-key",
      );
      expect(JSON.parse(String(options?.body))).toEqual(draft);
    }
  });
  it.each([
    { ...me, encryption: { enabled: true } },
    { ...me, auth: { scope: "read" } },
  ])(
    "blocks a plaintext create before sending task content",
    async (account) => {
      const fetcher = vi.fn<typeof fetch>(async () => response(account));
      const api = await connect(direct, token, fetcher);
      await expect(
        api.create({ title: "Private", priority: 4 }, "a"),
      ).rejects.toThrow();
      expect(fetcher.mock.calls.map(([, o]) => o?.method)).toEqual(["GET"]);
    },
  );
  it("addresses a recurring occurrence by the date the user saw", async () => {
    const fetcher = vi.fn<typeof fetch>(async () => response({ id: "abc" }));
    const api = await connect(direct, token, fetcher);
    await api.complete({
      id: "abc",
      recurrence: "every day",
      due: { date: "2026-12-07" },
    });
    expect(fetcher.mock.calls[0][0]).toBe(
      direct.server + "/api/v1/tasks/abc/occurrences/2026-12-07/complete",
    );
  });
  it("encodes task links", () =>
    expect(taskURL("https://tasks.test", "a&b")).toBe(
      "https://tasks.test/?task=a%26b",
    ));
});

it("reads the server's inherited AI exclusions and distinguishes an absent policy", async () => {
  const account = {
    user: { id: "user" },
    auth: { scope: "read" },
    encryption: { enabled: false },
  };
  for (const [field, expected] of [
    [
      ["parent", "child"],
      ["parent", "child"],
    ],
    [[], []],
    [undefined, undefined],
    [[false], undefined],
  ] as const) {
    const api = await connect(
      { server: "https://todo.example.test", token: "test" },
      async () => "",
      async () =>
        new Response(
          JSON.stringify({ ...account, agent_excluded_projects: field }),
          { headers: { "Content-Type": "application/json" } },
        ),
    );
    expect((await api.account()).excludedProjects).toEqual(expected);
  }
});
