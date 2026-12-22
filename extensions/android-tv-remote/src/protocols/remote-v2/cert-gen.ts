import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

export interface ClientCertificate {
  certPem: string;
  keyPem: string;
  certDer: Buffer;
  commonName: string;
}

function derLen(len: number): Buffer {
  if (len < 0x80) return Buffer.from([len]);
  const bytes: number[] = [];
  let n = len;
  while (n > 0) {
    bytes.unshift(n & 0xff);
    n >>>= 8;
  }
  return Buffer.from([0x80 | bytes.length, ...bytes]);
}

function derTag(tag: number, content: Buffer): Buffer {
  return Buffer.concat([Buffer.from([tag]), derLen(content.length), content]);
}

const derSeq = (...items: Buffer[]) => derTag(0x30, Buffer.concat(items));
const derSet = (...items: Buffer[]) => derTag(0x31, Buffer.concat(items));
const derInt = (buf: Buffer): Buffer => {
  let b = buf;
  while (b.length > 1 && b[0] === 0 && (b[1] & 0x80) === 0) {
    b = b.subarray(1);
  }
  if (b[0] & 0x80) {
    b = Buffer.concat([Buffer.from([0x00]), b]);
  }
  return derTag(0x02, b);
};
const derBitString = (buf: Buffer) => derTag(0x03, Buffer.concat([Buffer.from([0x00]), buf]));
const derUtf8 = (str: string) => derTag(0x0c, Buffer.from(str, "utf8"));

function derUtcTime(d: Date): Buffer {
  const pad = (n: number) => String(n).padStart(2, "0");
  const s =
    String(d.getUTCFullYear()).slice(-2) +
    pad(d.getUTCMonth() + 1) +
    pad(d.getUTCDate()) +
    pad(d.getUTCHours()) +
    pad(d.getUTCMinutes()) +
    pad(d.getUTCSeconds()) +
    "Z";
  return derTag(0x17, Buffer.from(s, "ascii"));
}

function derGenTime(d: Date): Buffer {
  const pad = (n: number) => String(n).padStart(2, "0");
  const s =
    String(d.getUTCFullYear()) +
    pad(d.getUTCMonth() + 1) +
    pad(d.getUTCDate()) +
    pad(d.getUTCHours()) +
    pad(d.getUTCMinutes()) +
    pad(d.getUTCSeconds()) +
    "Z";
  return derTag(0x18, Buffer.from(s, "ascii"));
}

// OIDs: sha256WithRSAEncryption (1.2.840.113549.1.1.11), commonName (2.5.4.3)
const OID_SHA256_RSA = Buffer.from([0x06, 0x09, 0x2a, 0x86, 0x48, 0x86, 0xf7, 0x0d, 0x01, 0x01, 0x0b]);
const OID_CN = Buffer.from([0x06, 0x03, 0x55, 0x04, 0x03]);
const DER_NULL = Buffer.from([0x05, 0x00]);

/**
 * Generates a self-signed RSA-2048 X.509 v3 certificate in pure Node.js without external libraries.
 * Note: RSA-2048 is mandatory for Android TV Remote Protocol v2 because Polo PairingSecret hashes
 * the RSA modulus and public exponent directly (ECDSA certificates break pairing).
 */
export function generateSelfSignedRsaCert(commonName: string): ClientCertificate {
  const { publicKey, privateKey } = crypto.generateKeyPairSync("rsa", {
    modulusLength: 2048,
    publicExponent: 0x10001,
  });

  const spkiDer = publicKey.export({ type: "spki", format: "der" });
  const keyPem = privateKey.export({ type: "pkcs8", format: "pem" }) as string;

  const serialBytes = crypto.randomBytes(16);
  serialBytes[0] &= 0x7f;
  if (serialBytes[0] === 0) serialBytes[0] = 0x01;

  // Backdate 24h to tolerate TV RTC clock skew; valid for 20 years
  const notBefore = new Date(Date.now() - 86_400_000);
  const notAfter = new Date(Date.now() + 20 * 365 * 86_400_000);
  const encodeTime = (d: Date) => (d.getUTCFullYear() >= 2050 ? derGenTime(d) : derUtcTime(d));

  const sigAlg = derSeq(OID_SHA256_RSA, DER_NULL);
  const name = derSeq(derSet(derSeq(OID_CN, derUtf8(commonName))));

  const tbsCertificate = derSeq(
    derTag(0xa0, derInt(Buffer.from([0x02]))), // X.509 v3 (2)
    derInt(serialBytes),
    sigAlg,
    name,
    derSeq(encodeTime(notBefore), encodeTime(notAfter)),
    name,
    spkiDer
  );

  const signer = crypto.createSign("RSA-SHA256");
  signer.update(tbsCertificate);
  const signature = signer.sign(privateKey);

  const certDer = derSeq(tbsCertificate, sigAlg, derBitString(signature));
  const b64Lines =
    certDer
      .toString("base64")
      .match(/.{1,64}/g)
      ?.join("\n") ?? "";
  const certPem = `-----BEGIN CERTIFICATE-----\n${b64Lines}\n-----END CERTIFICATE-----\n`;

  return { certPem, keyPem, certDer, commonName };
}

/**
 * Loads or generates a unique per-Mac RSA-2048 client certificate inside Raycast's support directory.
 */
export function getOrCreateClientCertificate(supportPath: string): ClientCertificate {
  const certsDir = path.join(supportPath, "certs");
  const certFile = path.join(certsDir, "atv-client-cert.pem");
  const keyFile = path.join(certsDir, "atv-client-key.pem");
  const metaFile = path.join(certsDir, "atv-client-meta.json");

  if (fs.existsSync(certFile) && fs.existsSync(keyFile)) {
    const certPem = fs.readFileSync(certFile, "utf8");
    const keyPem = fs.readFileSync(keyFile, "utf8");
    const x509 = new crypto.X509Certificate(certPem);
    let commonName = x509.subject.replace(/^CN=/, "");
    if (fs.existsSync(metaFile)) {
      try {
        const meta = JSON.parse(fs.readFileSync(metaFile, "utf8")) as { commonName?: string };
        if (meta.commonName) commonName = meta.commonName;
      } catch {
        // Ignore corrupt metadata
      }
    }
    return { certPem, keyPem, certDer: x509.raw, commonName };
  }

  fs.mkdirSync(certsDir, { recursive: true, mode: 0o700 });
  const hostSlug = os
    .hostname()
    .replace(/[^a-zA-Z0-9-]/g, "")
    .slice(0, 16)
    .toLowerCase();
  const shortId = crypto.randomBytes(4).toString("hex");
  const commonName = `raycast-atv-${hostSlug || "mac"}-${shortId}`;

  const generated = generateSelfSignedRsaCert(commonName);
  fs.writeFileSync(certFile, generated.certPem, { mode: 0o600 });
  fs.writeFileSync(keyFile, generated.keyPem, { mode: 0o600 });
  fs.writeFileSync(metaFile, JSON.stringify({ commonName, createdAt: Date.now() }, null, 2), { mode: 0o600 });

  return generated;
}

export function extractRsaComponents(pemOrDer: string | Buffer): { modulus: Buffer; exponent: Buffer } {
  const certObj =
    typeof pemOrDer === "string" ? new crypto.X509Certificate(pemOrDer) : new crypto.X509Certificate(pemOrDer);
  const jwk = certObj.publicKey.export({ format: "jwk" });
  if (jwk.kty !== "RSA" || !jwk.n || !jwk.e) {
    throw new Error(`Expected RSA certificate for Android TV pairing, got key type: ${String(jwk.kty)}`);
  }

  let modulus = Buffer.from(jwk.n, "base64url");
  while (modulus.length > 1 && modulus[0] === 0x00) {
    modulus = modulus.subarray(1);
  }

  let exponent = Buffer.from(jwk.e, "base64url");
  while (exponent.length > 1 && exponent[0] === 0x00) {
    exponent = exponent.subarray(1);
  }
  // Polo expects big-endian exponent bytes (e.g. 0x01 0x00 0x01 for 65537)
  if (exponent.length < 2) {
    exponent = Buffer.concat([Buffer.alloc(2 - exponent.length, 0), exponent]);
  }
  return { modulus, exponent };
}

export class PinChecksumError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "PinChecksumError";
  }
}

/**
 * Computes the 32-byte Polo v2 PairingSecret SHA-256 digest and verifies the 1-byte PIN checksum prefix
 * locally so mistyped PINs never abort the TV's pairing dialog.
 */
export function computePairingSecret(clientCertPem: string, serverCertDer: Buffer, hexPin6: string): Buffer {
  const cleanPin = hexPin6.replace(/[\s-]/g, "").toUpperCase();
  if (!/^[0-9A-F]{6}$/.test(cleanPin)) {
    throw new PinChecksumError("PIN must be 6 hexadecimal characters (0–9, A–F) shown on your TV.");
  }

  const client = extractRsaComponents(clientCertPem);
  const server = extractRsaComponents(serverCertDer);
  const nonceBytes = Buffer.from(cleanPin.slice(2), "hex");

  const digest = crypto
    .createHash("sha256")
    .update(client.modulus)
    .update(client.exponent)
    .update(server.modulus)
    .update(server.exponent)
    .update(nonceBytes)
    .digest();

  const expectedPrefix = parseInt(cleanPin.slice(0, 2), 16);
  if (digest[0] !== expectedPrefix) {
    throw new PinChecksumError("Incorrect PIN — double-check the 6 characters displayed on your TV screen.");
  }

  return digest;
}

/**
 * Normalizes a certificate's SHA-256 fingerprint to lowercase hex without colons for TOFU pinning.
 */
export function computeCertSha256Hex(certDer: Buffer): string {
  return crypto.createHash("sha256").update(certDer).digest("hex").toLowerCase();
}
