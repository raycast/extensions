import {
  GCM_IV_BYTES,
  KDF_SALT_BYTES,
  LINK_KEY_BYTES,
  PASSPHRASE_VERIFIER_BYTES,
  PBKDF2_ENCRYPT_INFO,
  PBKDF2_VERIFIER_INFO,
  SLIP_ID_BYTES,
} from "./constants";
import { pbkdf2Sha256 } from "./pbkdf2";
import { base64UrlToBytes, bytesToBase64Url, uint8ArrayToArrayBuffer, utf8ToBytes } from "./encoding";

function randomBytes(length: number): Uint8Array {
  const bytes = new Uint8Array(length);
  crypto.getRandomValues(bytes);
  return bytes;
}

function combineDomainSalt(kdfSalt: Uint8Array, info: string): Uint8Array {
  const infoBytes = utf8ToBytes(info);
  const combined = new Uint8Array(kdfSalt.length + infoBytes.length);
  combined.set(kdfSalt);
  combined.set(infoBytes, kdfSalt.length);
  return combined;
}

async function pbkdf2Bytes(
  password: Uint8Array,
  salt: Uint8Array,
  info: string,
  lengthBits: number,
): Promise<Uint8Array> {
  const domainSalt = combineDomainSalt(salt, info);
  return pbkdf2Sha256(password, domainSalt, undefined, lengthBits / 8);
}

async function deriveAesKey(
  linkKeyBytes: Uint8Array,
  passphrase: string,
  kdfSalt: Uint8Array,
  info: string,
): Promise<CryptoKey> {
  const passphraseBytes = utf8ToBytes(passphrase);
  const password = new Uint8Array(linkKeyBytes.length + passphraseBytes.length);
  password.set(linkKeyBytes);
  password.set(passphraseBytes, linkKeyBytes.length);

  const keyBytes = await pbkdf2Bytes(password, kdfSalt, info, 256);
  return crypto.subtle.importKey("raw", uint8ArrayToArrayBuffer(keyBytes), "AES-GCM", false, ["encrypt", "decrypt"]);
}

export function generateLinkKey(): string {
  return bytesToBase64Url(randomBytes(LINK_KEY_BYTES));
}

export function generateSlipId(): string {
  return bytesToBase64Url(randomBytes(SLIP_ID_BYTES));
}

export function generateKdfSalt(): string {
  return bytesToBase64Url(randomBytes(KDF_SALT_BYTES));
}

export function generateClientIv(): string {
  return bytesToBase64Url(randomBytes(GCM_IV_BYTES));
}

export async function derivePassphraseVerifier(linkKey: string, passphrase: string, kdfSalt: string): Promise<string> {
  const linkKeyBytes = base64UrlToBytes(linkKey);
  const saltBytes = base64UrlToBytes(kdfSalt);
  const passphraseBytes = utf8ToBytes(passphrase);
  const password = new Uint8Array(linkKeyBytes.length + passphraseBytes.length);
  password.set(linkKeyBytes);
  password.set(passphraseBytes, linkKeyBytes.length);

  const verifier = await pbkdf2Bytes(password, saltBytes, PBKDF2_VERIFIER_INFO, PASSPHRASE_VERIFIER_BYTES * 8);
  return bytesToBase64Url(verifier);
}

export interface ClientEncryptResult {
  ciphertext: string;
  clientIv: string;
  kdfSalt: string;
  passphraseVerifier?: string;
}

export async function encryptSecretForUpload(
  plaintext: string,
  linkKey: string,
  passphrase?: string,
  existingKdfSalt?: string,
  existingClientIv?: string,
): Promise<ClientEncryptResult> {
  const kdfSalt = existingKdfSalt ?? generateKdfSalt();
  const clientIv = existingClientIv ?? generateClientIv();
  const linkKeyBytes = base64UrlToBytes(linkKey);
  const kdfSaltBytes = base64UrlToBytes(kdfSalt);
  const ivBytes = base64UrlToBytes(clientIv);

  const key = await deriveAesKey(linkKeyBytes, passphrase ?? "", kdfSaltBytes, PBKDF2_ENCRYPT_INFO);

  const plainBytes = utf8ToBytes(plaintext);
  const cipherBuf = await crypto.subtle.encrypt(
    { name: "AES-GCM", iv: uint8ArrayToArrayBuffer(ivBytes) },
    key,
    uint8ArrayToArrayBuffer(plainBytes),
  );

  const result: ClientEncryptResult = {
    ciphertext: bytesToBase64Url(new Uint8Array(cipherBuf)),
    clientIv,
    kdfSalt,
  };

  if (passphrase && passphrase.length > 0) {
    result.passphraseVerifier = await derivePassphraseVerifier(linkKey, passphrase, kdfSalt);
  }

  return result;
}
