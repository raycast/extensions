import { environment } from "@raycast/api";
import { link, mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { generate } from "selfsigned";
import { Agent } from "undici";
import { X509Certificate } from "node:crypto";
import http from "node:http";
import https from "node:https";
import { TLSSocket } from "node:tls";
import type { Socket } from "node:net";

const CERT_VALIDITY_YEARS = 10;

async function loadCertificate() {
  const directory = join(environment.supportPath, "tls");
  const file = join(directory, "device-identity.pem");
  try {
    const pem = await readFile(file);
    return { cert: pem, key: pem };
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
  }

  let identity: string;
  try {
    const [cert, key] = await Promise.all([
      readFile(join(directory, "client-cert.pem"), "utf8"),
      readFile(join(directory, "client-key.pem"), "utf8"),
    ]);
    identity = `${cert.trim()}\n${key.trim()}\n`;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
    const notAfterDate = new Date();
    notAfterDate.setFullYear(notAfterDate.getFullYear() + CERT_VALIDITY_YEARS);
    const { cert, private: key } = await generate([{ name: "commonName", value: "LocalSend User" }], {
      keySize: 2048,
      algorithm: "sha256",
      notAfterDate,
    });
    identity = `${cert.trim()}\n${key.trim()}\n`;
  }

  await mkdir(directory, { recursive: true, mode: 0o700 });
  const temporary = await mkdtemp(join(directory, ".identity-"));
  try {
    const candidate = join(temporary, "identity.pem");
    await writeFile(candidate, identity, { mode: 0o600 });
    try {
      await link(candidate, file);
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "EEXIST") throw error;
    }
  } finally {
    await rm(temporary, { recursive: true });
  }
  const pem = await readFile(file);
  return { cert: pem, key: pem };
}

let certificate: Promise<{ cert: Buffer; key: Buffer }> | undefined;

function getClientCertificate() {
  return (certificate ??= loadCertificate().catch((error) => {
    certificate = undefined;
    throw error;
  }));
}

export async function getCertificateFingerprint() {
  const { cert } = await getClientCertificate();
  return new X509Certificate(cert).fingerprint256.replaceAll(":", "");
}

export function getPeerFingerprint(socket: Socket) {
  if (!(socket instanceof TLSSocket)) return;
  return socket.getPeerCertificate()?.fingerprint256?.replaceAll(":", "");
}

export type DeviceServer = http.Server | https.Server;

export async function createDeviceServer(encrypted: boolean, listener: http.RequestListener): Promise<DeviceServer> {
  if (!encrypted) return http.createServer(listener);
  // LocalSend peers use self-signed identities rather than a shared CA.
  return https.createServer(
    { ...(await getClientCertificate()), requestCert: true, rejectUnauthorized: false },
    listener,
  );
}

let httpsDeviceDispatcher: Promise<Agent> | undefined;

// LocalSend devices serve HTTPS with a self-signed certificate generated on
// the device itself — the protocol has no certificate authority — so TLS
// certificate verification must be disabled for connections to devices.
function getHttpsDeviceDispatcher(): Promise<Agent> {
  if (!httpsDeviceDispatcher) {
    httpsDeviceDispatcher = getClientCertificate()
      .then(({ cert, key }) => new Agent({ connect: { rejectUnauthorized: false, cert, key } }))
      .catch((error) => {
        console.error("Failed to create a LocalSend client certificate:", error);
        // Try again on the next request, and still reach receivers that don't require one.
        httpsDeviceDispatcher = undefined;
        return new Agent({ connect: { rejectUnauthorized: false } });
      });
  }
  return httpsDeviceDispatcher;
}

/**
 * fetch() wrapper for LocalSend device connections. Disables TLS certificate
 * verification for https:// URLs (LocalSend devices use self-signed
 * certificates by design) and presents a client certificate for receivers
 * that require one; http:// URLs are passed through unchanged.
 */
export const deviceFetch = async (url: string, init?: RequestInit): Promise<Response> => {
  if (!url.startsWith("https:")) {
    return fetch(url, init);
  }
  return fetch(url, { ...init, dispatcher: await getHttpsDeviceDispatcher() } as RequestInit);
};
