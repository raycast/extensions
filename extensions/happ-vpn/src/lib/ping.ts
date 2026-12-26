import { Color } from "@raycast/api";
import { execFile } from "node:child_process";
import dns from "node:dns";
import http from "node:http";
import https from "node:https";
import net from "node:net";
import os from "node:os";
import { performance } from "node:perf_hooks";
import tls from "node:tls";
import { promisify } from "node:util";
import { CountryServerEntry } from "./countries";
import { getHappTcpingPath, HappStatus } from "./happ";

const execFileAsync = promisify(execFile);

export interface EndpointPingResult {
  label: string;
  target: string;
  rttMs: number | null;
  handshakeMs: number | null;
  via: string;
  error?: string;
}

export interface ServerTcpPingResult {
  host: string;
  port: number;
  latencyMs: number | null;
  method: "direct-nic" | "happ-tcping" | "tcp-socket";
  error?: string;
}

export function getPingColor(ms: number | null): Color {
  if (ms === null) return Color.Red;
  if (ms < 90) return Color.Green;
  if (ms <= 220) return Color.Yellow;
  return Color.Orange;
}

export function formatPingValue(ms: number | null): string {
  return ms === null ? "Timeout" : `${Math.round(ms)} ms`;
}

function singleTcpConnectMs(ip: string, port: number, localAddress: string | null, timeoutMs: number): Promise<number> {
  return new Promise((resolve, reject) => {
    const start = performance.now();
    const socket = net.createConnection({
      host: ip,
      port,
      ...(localAddress ? { localAddress } : {}),
    });
    let settled = false;

    const finish = (err?: Error, ms?: number) => {
      if (settled) return;
      settled = true;
      socket.destroy();
      if (err || ms === undefined) {
        reject(err ?? new Error("TCP failed"));
      } else {
        resolve(ms);
      }
    };

    socket.setTimeout(timeoutMs);
    socket.once("connect", () => finish(undefined, Math.max(1, Math.round(performance.now() - start))));
    socket.once("timeout", () => finish(new Error("TCP timeout")));
    socket.once("error", (err) => finish(err));
  });
}

/**
 * Measures real direct TCP RTT to a VPN server host:port.
 * Binds to the physical gateway NIC IP when TUN is active so Wintun does not intercept SYNs with fake ~1-10ms replies.
 */
function detectFallbackPhysicalIpv4(): string | null {
  const virtualPattern =
    /happ|tun|wintun|sing|xray|radmin|hamachi|zerotier|tailscale|vethernet|wsl|loopback|bluetooth|teredo|vmware|vbox/i;
  const interfaces = os.networkInterfaces();
  for (const [name, addrs] of Object.entries(interfaces)) {
    if (virtualPattern.test(name) || !addrs) continue;
    for (const addr of addrs) {
      if (addr.family === "IPv4" && !addr.internal && !addr.address.startsWith("169.254.")) {
        return addr.address;
      }
    }
  }
  return null;
}

export async function measureServerTcpPing(
  host: string,
  port: number,
  status?: HappStatus,
  timeoutMs = 3200,
): Promise<ServerTcpPingResult> {
  const physicalIp = status?.physicalLocalIp ?? detectFallbackPhysicalIpv4();
  const tunActive = Boolean(status?.tunActive);

  // When TUN is inactive and happ-tcping.exe is present (no physical bind needed), happ-tcping is available too,
  // but pre-resolved IP + physical NIC socket works identicallywhether TUN is ON or OFF!
  let targetIp = host;
  if (!net.isIP(host)) {
    try {
      const resolved = await dns.promises.lookup(host, { family: 4 });
      targetIp = resolved.address;
    } catch (err) {
      return {
        host,
        port,
        latencyMs: null,
        method: physicalIp ? "direct-nic" : "tcp-socket",
        error: err instanceof Error ? err.message : "DNS failed",
      };
    }
  }

  if (physicalIp || !tunActive) {
    try {
      const sample1 = await singleTcpConnectMs(targetIp, port, physicalIp, timeoutMs);
      let best = sample1;
      try {
        const sample2 = await singleTcpConnectMs(targetIp, port, physicalIp, timeoutMs);
        best = Math.min(sample1, sample2);
      } catch {
        // Keep sample1 if second quick probe fails
      }
      return {
        host,
        port,
        latencyMs: best,
        method: physicalIp ? "direct-nic" : "tcp-socket",
      };
    } catch (err) {
      if (!tunActive) {
        const tcpingPath = getHappTcpingPath(status?.executablePath ?? null);
        if (tcpingPath) {
          try {
            const { stdout } = await execFileAsync(tcpingPath, [targetIp, String(port)], {
              timeout: timeoutMs,
              windowsHide: true,
              encoding: "utf8",
            });
            const parsed = Number.parseInt(stdout.trim(), 10);
            if (Number.isFinite(parsed) && parsed >= 0) {
              return { host, port, latencyMs: parsed, method: "happ-tcping" };
            }
          } catch {
            // Fall through
          }
        }
      }
      return {
        host,
        port,
        latencyMs: null,
        method: physicalIp ? "direct-nic" : "tcp-socket",
        error: err instanceof Error ? err.message : "Unreachable",
      };
    }
  }

  // Fallback if TUN is active on an OS where physicalLocalIp could not be determined
  try {
    const ms = await singleTcpConnectMs(targetIp, port, null, timeoutMs);
    return { host, port, latencyMs: ms, method: "tcp-socket" };
  } catch (err) {
    return {
      host,
      port,
      latencyMs: null,
      method: "tcp-socket",
      error: err instanceof Error ? err.message : "Unreachable",
    };
  }
}

/**
 * Tests all servers with known host:port across all subscriptions with bounded concurrency,
 * returning per-server latency and the overall fastest reachable server.
 */
export async function pingAllServers(
  servers: CountryServerEntry[],
  status?: HappStatus,
  concurrency = 8,
): Promise<{
  byId: Record<string, ServerTcpPingResult>;
  fastest: { server: CountryServerEntry; latencyMs: number } | null;
}> {
  const testable = servers.filter((s) => Boolean(s.host));
  const byId: Record<string, ServerTcpPingResult> = {};
  let cursor = 0;

  async function worker() {
    while (cursor < testable.length) {
      const idx = cursor++;
      const srv = testable[idx];
      const res = await measureServerTcpPing(srv.host!, srv.port ?? 443, status);
      byId[srv.id] = res;
    }
  }

  const workerCount = Math.min(concurrency, Math.max(1, testable.length));
  await Promise.all(Array.from({ length: workerCount }, () => worker()));

  let fastest: { server: CountryServerEntry; latencyMs: number } | null = null;
  for (const srv of testable) {
    const res = byId[srv.id];
    if (res && res.latencyMs !== null) {
      if (!fastest || res.latencyMs < fastest.latencyMs) {
        fastest = { server: srv, latencyMs: res.latencyMs };
      }
    }
  }

  return { byId, fastest };
}

function sendRawHttp204OnTls(
  tlsSocket: tls.TLSSocket,
  hostname: string,
  reqPath: string,
  timeoutMs = 6000,
): Promise<number> {
  return new Promise((resolve, reject) => {
    const start = performance.now();
    let buffer = "";
    let done = false;

    const timer = setTimeout(() => {
      cleanup();
      reject(new Error("HTTP 204 probe timed out"));
    }, timeoutMs);

    const onData = (chunk: Buffer) => {
      buffer += chunk.toString("latin1");
      if (buffer.includes("\r\n\r\n")) {
        const elapsed = Math.round(performance.now() - start);
        const statusLine = buffer.split("\r\n", 1)[0];
        cleanup();
        if (!/^HTTP\/1\.[01]\s+(204|200)/.test(statusLine)) {
          reject(new Error(`Unexpected response: ${statusLine}`));
          return;
        }
        resolve(elapsed);
      }
    };

    const onError = (err: Error) => {
      cleanup();
      reject(err);
    };

    const onClose = () => {
      if (!done) {
        cleanup();
        reject(new Error("TLS connection closed early"));
      }
    };

    function cleanup() {
      done = true;
      clearTimeout(timer);
      tlsSocket.off("data", onData);
      tlsSocket.off("error", onError);
      tlsSocket.off("close", onClose);
    }

    tlsSocket.on("data", onData);
    tlsSocket.once("error", onError);
    tlsSocket.once("close", onClose);
    tlsSocket.write(
      `GET ${reqPath} HTTP/1.1\r\nHost: ${hostname}\r\nUser-Agent: Raycast-Happ-VPN\r\nConnection: keep-alive\r\n\r\n`,
    );
  });
}

async function measureHttpsKeepAliveViaHttpProxy(
  proxyPort: number,
  hostname: string,
  reqPath: string,
  label: string,
): Promise<EndpointPingResult> {
  return new Promise((resolve) => {
    const connectStart = performance.now();
    const req = http.request({
      host: "127.0.0.1",
      port: proxyPort,
      method: "CONNECT",
      path: `${hostname}:443`,
      timeout: 7000,
    });

    req.once("connect", (res, socket) => {
      if (res.statusCode !== 200) {
        socket.destroy();
        resolve({
          label,
          target: hostname,
          rttMs: null,
          handshakeMs: null,
          via: `Xray Proxy 127.0.0.1:${proxyPort}`,
          error: `Proxy CONNECT HTTP ${res.statusCode}`,
        });
        return;
      }

      const tlsSocket = tls.connect({
        socket,
        servername: hostname,
      });

      tlsSocket.once("secureConnect", async () => {
        try {
          await sendRawHttp204OnTls(tlsSocket, hostname, reqPath);
          const handshakeMs = Math.round(performance.now() - connectStart);
          const rtt1 = await sendRawHttp204OnTls(tlsSocket, hostname, reqPath);
          const rtt2 = await sendRawHttp204OnTls(tlsSocket, hostname, reqPath);
          tlsSocket.destroy();
          resolve({
            label,
            target: hostname,
            rttMs: Math.round((rtt1 + rtt2) / 2),
            handshakeMs,
            via: `VPN Proxy (127.0.0.1:${proxyPort})`,
          });
        } catch (err) {
          tlsSocket.destroy();
          resolve({
            label,
            target: hostname,
            rttMs: null,
            handshakeMs: null,
            via: `VPN Proxy (127.0.0.1:${proxyPort})`,
            error: err instanceof Error ? err.message : String(err),
          });
        }
      });

      tlsSocket.once("error", (err) => {
        tlsSocket.destroy();
        resolve({
          label,
          target: hostname,
          rttMs: null,
          handshakeMs: null,
          via: `VPN Proxy (127.0.0.1:${proxyPort})`,
          error: err.message,
        });
      });
    });

    req.once("timeout", () => {
      req.destroy(new Error("Proxy CONNECT timed out"));
    });

    req.once("error", (err) => {
      resolve({
        label,
        target: hostname,
        rttMs: null,
        handshakeMs: null,
        via: `VPN Proxy (127.0.0.1:${proxyPort})`,
        error: err.message,
      });
    });

    req.end();
  });
}

function singleAgentGet(agent: https.Agent, urlStr: string, timeoutMs = 6000): Promise<number> {
  return new Promise((resolve, reject) => {
    const start = performance.now();
    const req = https.get(urlStr, { agent, timeout: timeoutMs }, (res) => {
      const elapsed = Math.round(performance.now() - start);
      res.resume();
      res.once("end", () => resolve(elapsed));
    });
    req.once("timeout", () => req.destroy(new Error("HTTPS probe timeout")));
    req.once("error", reject);
  });
}

async function measureHttpsKeepAliveDirect(
  hostname: string,
  reqPath: string,
  label: string,
  viaLabel: string,
): Promise<EndpointPingResult> {
  const agent = new https.Agent({ keepAlive: true, maxSockets: 1 });
  const urlStr = `https://${hostname}${reqPath}`;
  try {
    const handshakeMs = await singleAgentGet(agent, urlStr);
    const rtt1 = await singleAgentGet(agent, urlStr);
    const rtt2 = await singleAgentGet(agent, urlStr);
    return {
      label,
      target: hostname,
      rttMs: Math.round((rtt1 + rtt2) / 2),
      handshakeMs,
      via: viaLabel,
    };
  } catch (err) {
    return {
      label,
      target: hostname,
      rttMs: null,
      handshakeMs: null,
      via: viaLabel,
      error: err instanceof Error ? err.message : String(err),
    };
  } finally {
    agent.destroy();
  }
}

export async function runPingSuite(status: HappStatus): Promise<{
  endpoints: EndpointPingResult[];
}> {
  const httpProxyPort = status.connected
    ? status.listeningPorts.includes(10809)
      ? 10809
      : (status.listeningPorts.find((p) => p !== 10808) ?? null)
    : null;

  const probeTargets = [
    { label: "Cloudflare Edge (1-RTT)", hostname: "cp.cloudflare.com", path: "/generate_204" },
    { label: "Google Edge (1-RTT)", hostname: "www.gstatic.com", path: "/generate_204" },
  ];

  const viaLabel = status.connected ? (status.tunActive ? "VPN TUN Tunnel" : "System Route") : "Direct (VPN Off)";

  const endpoints = await Promise.all(
    probeTargets.map((target) =>
      httpProxyPort
        ? measureHttpsKeepAliveViaHttpProxy(httpProxyPort, target.hostname, target.path, target.label)
        : measureHttpsKeepAliveDirect(target.hostname, target.path, target.label, viaLabel),
    ),
  );
  return { endpoints };
}
