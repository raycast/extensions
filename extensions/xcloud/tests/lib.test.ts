import { LocalStorage } from "@raycast/api";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { api, dashboardLink, dashboardOrigin, getScope, selectTeam } from "../src/lib/api";
import { codeBlock, serverProblems, siteStatus, toNumber } from "../src/lib/format";
import { isTaskDone, poll } from "../src/lib/poll";
import { parsePing, serverAddress, sshCommand, sshUrl } from "../src/lib/ssh";
import type { OverviewServer, Site } from "../src/lib/types";
import { preferences } from "./raycast-stub";

const fetchMock = vi.fn();
const reply = (status: number, body: unknown, headers?: Record<string, string>) =>
  new Response(typeof body === "string" ? body : JSON.stringify(body), { status, headers });
const sent = (call = 0) => ({ url: fetchMock.mock.calls[call][0] as URL, init: fetchMock.mock.calls[call][1] });

beforeEach(async () => {
  vi.stubGlobal("fetch", fetchMock);
  fetchMock.mockReset();
  preferences.apiToken = "1|test";
  preferences.dashboardUrl = "https://app.xcloud.host";
  await LocalStorage.clear();
});
afterEach(() => vi.unstubAllGlobals());

describe("requests", () => {
  it("sends the chosen team, except when listing teams", async () => {
    fetchMock.mockImplementation(async () => reply(200, { success: true, data: [] }));
    await selectTeam({ uuid: "team-2", name: "Agency" });
    await api.server("a/b");
    await api.teams();
    expect(sent(0).init.headers["X-Team-Id"]).toBe("team-2");
    expect(sent(0).url.pathname).toBe("/api/v1/servers/a%2Fb");
    expect(sent(1).init.headers["X-Team-Id"]).toBeUndefined();
  });

  it("does not carry a team over to another token", async () => {
    await selectTeam({ uuid: "team-2", name: "Agency" });
    const before = await getScope();
    preferences.apiToken = "2|other";
    const after = await getScope();
    expect(before).toContain("team-2");
    expect(after).toContain("default");
    expect(after.split(":")[0]).not.toBe(before.split(":")[0]);
  });

  it("explains errors, and links to the plan when one is needed", async () => {
    fetchMock.mockResolvedValueOnce(reply(401, { message: "Unauthenticated." }));
    await expect(api.teams()).rejects.toMatchObject({ status: 401, message: expect.stringContaining("invalid") });
    fetchMock.mockResolvedValueOnce(reply(429, { message: "Too Many Attempts." }, { "Retry-After": "12" }));
    await expect(api.teams()).rejects.toThrow("12 seconds");
    fetchMock.mockResolvedValueOnce(
      reply(403, { success: false, message: "Upgrade", errors: { code: "plan_feature_locked", dashboard_url: "/x" } }),
    );
    await expect(api.teams()).rejects.toMatchObject({
      code: "plan_feature_locked",
      dashboardUrl: "https://app.xcloud.host/x",
    });
    fetchMock.mockResolvedValueOnce(
      reply(403, { success: false, message: "Invalid ability provided.", errors: { code: "forbidden_ability" } }),
    );
    await expect(api.teams()).rejects.toMatchObject({
      message: expect.stringContaining("does not have permission"),
      dashboardUrl: "https://app.xcloud.host/user/api-tokens",
    });
    fetchMock.mockResolvedValueOnce(reply(502, "<html>Bad gateway</html>"));
    await expect(api.teams()).rejects.toMatchObject({ status: 502 });
  });

  it("never sends the token over plain http", async () => {
    preferences.dashboardUrl = "http://panel.example.com";
    await expect(api.teams()).rejects.toThrow("https://");
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("accepts a provider address with or without a path", () => {
    preferences.dashboardUrl = "panel.example.com/login";
    expect(dashboardOrigin()).toBe("https://panel.example.com");
    expect(dashboardLink("/server/1")).toBe("https://panel.example.com/server/1");
    expect(dashboardLink("javascript:alert(1)")).toBeUndefined();
  });
});

describe("poll", () => {
  const fast = { intervalMs: 1, timeoutMs: 40 };

  it("survives a dropped connection and ends on the final status", async () => {
    fetchMock.mockRejectedValueOnce(new Error("offline"));
    fetchMock.mockResolvedValueOnce(reply(200, { success: true, data: { status: "running" } }));
    fetchMock.mockResolvedValueOnce(reply(200, { success: true, data: { status: "failed" } }));
    await expect(poll(() => api.event("s", "t"), isTaskDone, fast)).resolves.toEqual({ status: "failed" });
  });

  it("stops on a refusal, and reports nothing when time runs out", async () => {
    fetchMock.mockResolvedValueOnce(reply(403, { message: "No" }));
    await expect(poll(() => api.event("s", "t"), isTaskDone, fast)).rejects.toThrow("No");
    await expect(poll(async () => ({ status: "running" }), isTaskDone, fast)).resolves.toBeUndefined();
  });
});

describe("ssh", () => {
  it("builds commands only from safe users and real addresses", () => {
    expect(sshCommand("bakery_1", "203.0.113.7")).toBe("ssh bakery_1@203.0.113.7");
    expect(sshUrl("nobin", "2001:db8::1")).toBe("ssh://nobin@[2001:db8::1]");
    expect(() => sshCommand("-oProxyCommand=x", "203.0.113.7")).toThrow();
    expect(() => sshCommand("a b", "203.0.113.7")).toThrow();
    expect(() => serverAddress({ ip_address: "1.2.3.4; rm" })).toThrow();
  });

  it("reads ping results", () => {
    const answered =
      "4 packets transmitted, 4 packets received, 0.0% packet loss\nround-trip min/avg/max/stddev = 1.0/23.4/30.1/2.0 ms";
    expect(parsePing(answered)).toEqual({ sent: 4, received: 4, averageMs: 23.4 });
    expect(parsePing("4 packets transmitted, 0 packets received, 100.0% packet loss").received).toBe(0);
  });
});

describe("format", () => {
  it("parses the figures the server agent sends", () => {
    expect([toNumber("27.7575"), toNumber("13%"), toNumber(26), toNumber(null), toNumber("n/a")]).toEqual([
      27.7575,
      13,
      26,
      undefined,
      undefined,
    ]);
  });

  it("names what is wrong with a server", () => {
    const server: OverviewServer = { uuid: "1", name: "a", status: "provisioned", is_connected: true };
    expect(serverProblems(server)).toEqual([]);
    expect(serverProblems({ ...server, usage: { disk_percent: 91.4, disk_low: true } })).toEqual(["disk 91%"]);
    expect(serverProblems({ ...server, is_connected: false, usage: { cpu_high: true } })).toEqual(["disconnected"]);
  });

  it("does not call a broken or unfinished site live", () => {
    const site = { status: "provisioned", is_connected: true } as Site;
    expect(siteStatus(site).text).toBe("Live");
    expect(siteStatus({ ...site, is_git: true, deploy_state: "failed" }).text).toBe("Deploy Failed");
    expect(siteStatus({ ...site, status: "provisioning" }).text).not.toBe("Live");
    expect(siteStatus({ ...site, is_disabled: true }).text).toBe("Disabled");
  });

  it("keeps task output inside its code block", () => {
    expect(codeBlock("a\n```\n# b").startsWith("````\n")).toBe(true);
  });
});
