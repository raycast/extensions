import { afterEach, beforeEach, describe, expect, it } from "vitest";
import net from "node:net";
import type { AddressInfo } from "node:net";
import { BusyApi } from "../src/api/busy-api";
import { BusyClient } from "../src/api/client";
import { MockBar } from "./mock-bar";

let bar: MockBar;
beforeEach(async () => {
  bar = await new MockBar().start();
});
afterEach(() => bar.stop());

const PASSWORD = "Secret123";

describe("BusyClient", () => {
  it("sends the password header and returns validated data", async () => {
    bar.on("GET version", { body: { api_semver: "29.1.0", extra: true } });
    await expect(bar.api({ password: PASSWORD }).version()).resolves.toEqual({ api_semver: "29.1.0" });
    expect(bar.requests[0].headers["x-api-token"]).toBe(PASSWORD);
  });

  it("omits the password header when no password is set", async () => {
    bar.on("GET version", { body: { api_semver: "29.1.0" } });
    await bar.api().version();
    expect(bar.requests[0].headers).not.toHaveProperty("x-api-token");
  });

  it("sends an explicit zero length for a POST without a body", async () => {
    bar.on("POST apps/quit");
    await bar.api().quitApp();
    expect(bar.requests[0].headers["content-length"]).toBe("0");
  });

  it("reads responses with a padded Content-Length header, which fetch rejects", async () => {
    const body = '{"api_semver":"29.1.0"}';
    const server = net.createServer((socket) => {
      socket.once("data", () => {
        socket.end(`HTTP/1.1 200 OK\r\nContent-Length: ${body.length}         \r\n\r\n${body}`);
      });
    });
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    const baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
    try {
      const api = new BusyApi(new BusyClient({ baseUrl, timeoutMs: 1000 }));
      await expect(api.version()).resolves.toEqual({ api_semver: "29.1.0" });
    } finally {
      server.close();
    }
  });

  it.each([
    [401, "auth"],
    [403, "auth"],
    [404, "not-found"],
    [405, "unsupported"],
    [409, "conflict"],
    [413, "invalid-input"],
    [500, "http"],
  ])("maps HTTP %i to the kind %s", async (status, kind) => {
    bar.on("GET status", { status, body: { error: "Device detail" } });
    await expect(bar.api().status()).rejects.toMatchObject({ kind, status });
  });

  it("tells the user to add or replace the password", async () => {
    bar.on("GET status", { status: 403, body: { error: "Forbidden" } });
    await expect(bar.api().status()).rejects.toThrow(/Add it/);
    await expect(bar.api({ password: PASSWORD }).status()).rejects.toThrow(/Replace it/);
  });

  it("removes the password from device error text", async () => {
    bar.on("GET status", { status: 500, body: { error: `bad token ${PASSWORD}` } });
    await expect(bar.api({ password: PASSWORD }).status()).rejects.toThrow("bad token [redacted]");
  });

  it("treats the web interface page as a missing endpoint", async () => {
    bar.on("GET apps/running", { status: 404, raw: "<!doctype html><html></html>" });
    await expect(bar.api().runningApp()).rejects.toMatchObject({ kind: "unsupported" });
  });

  it.each([["not json"], [""], ['{"api_semver":29}'], ["null"]])("rejects the malformed body %j", async (raw) => {
    bar.on("GET version", { raw });
    await expect(bar.api().version()).rejects.toMatchObject({ kind: "invalid-response" });
  });

  it("stops after the timeout", async () => {
    bar.on("GET version", { body: { api_semver: "29.1.0" }, delayMs: 500 });
    await expect(bar.api({ timeoutMs: 50 }).version()).rejects.toMatchObject({ kind: "timeout" });
  });

  it("reports an unreachable device without its address", async () => {
    const api = bar.api();
    const { port } = new URL(bar.baseUrl);
    await bar.stop();
    const error = await api.version().catch((reason: Error) => reason);
    expect(error).toMatchObject({ kind: "offline" });
    expect((error as Error).message).not.toMatch(new RegExp(`127\\.0\\.0\\.1|${port}`));
    await bar.start();
  });
});
