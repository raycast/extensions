import { describe, expect, it, vi } from "vitest";
import { shareRefresh } from "./share-refresh";

const refresh = (token: string): RequestInit => ({
  method: "POST",
  body: new URLSearchParams({
    grant_type: "refresh_token",
    refresh_token: token,
  }),
});

describe("shareRefresh", () => {
  it("sends one request for simultaneous refreshes of a token", async () => {
    const send = vi.fn(async () => new Response('{"access_token":"a2"}'));
    const shared = shareRefresh(send);
    const replies = await Promise.all(
      Array.from({ length: 9 }, () =>
        shared.fetch("https://example.com/token", refresh("r1")),
      ),
    );
    expect(send).toHaveBeenCalledTimes(1);
    // Every caller can read the reply.
    for (const reply of replies) {
      expect(await reply.json()).toEqual({ access_token: "a2" });
    }
    expect(shared.refusedToken()).toBeUndefined();
  });

  it("refreshes again once the first exchange is over", async () => {
    const send = vi.fn(async () => new Response("{}"));
    const shared = shareRefresh(send);
    await shared.fetch("https://example.com/token", refresh("r1"));
    await shared.fetch("https://example.com/token", refresh("r2"));
    expect(send).toHaveBeenCalledTimes(2);
  });

  it("remembers which token was refused", async () => {
    const shared = shareRefresh(async () => new Response("", { status: 400 }));
    await shared.fetch("https://example.com/token", refresh("r1"));
    expect(shared.refusedToken()).toBe("r1");
  });

  it("doesn't take a passing problem for a refusal", async () => {
    for (const status of [403, 404, 405, 429, 500, 503]) {
      const shared = shareRefresh(async () => new Response("", { status }));
      await shared.fetch("https://example.com/token", refresh("r1"));
      expect(shared.refusedToken(), String(status)).toBeUndefined();
    }
  });

  it("rewords failures so the SDK recovers from them", async () => {
    const reply = async (status: number, error?: string) => {
      const shared = shareRefresh(
        async () => new Response(error && `{"error":"${error}"}`, { status }),
      );
      const response = await shared.fetch("https://a.test", refresh("r1"));
      const text = await response.text();
      return [response.status, text && JSON.parse(text).error];
    };
    expect(await reply(400, "invalid_request")).toEqual([400, "invalid_grant"]);
    expect(await reply(401, "access_denied")).toEqual([400, "invalid_grant"]);
    expect(await reply(401)).toEqual([400, "invalid_grant"]);
    expect(await reply(401, "invalid_client")).toEqual([401, "invalid_client"]);
    expect(await reply(400, "server_error")).toEqual([503, ""]);
    expect(await reply(404)).toEqual([503, ""]);
  });

  it("leaves other requests alone", async () => {
    const send = vi.fn(async () => new Response("{}"));
    const shared = shareRefresh(send);
    await Promise.all([
      shared.fetch("https://example.com/mcp", { body: "{}" }),
      shared.fetch("https://example.com/mcp", { body: "{}" }),
    ]);
    expect(send).toHaveBeenCalledTimes(2);
  });
});
