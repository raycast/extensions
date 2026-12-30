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
