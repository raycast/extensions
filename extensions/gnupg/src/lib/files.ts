import { existsSync } from "node:fs";
import { basename, dirname, extname, join } from "node:path";

const ENCRYPTED_EXTENSIONS = [".gpg", ".pgp", ".asc"];

export function encryptedPath(path: string): string {
  return uniquePath(`${path}.gpg`);
}

export function decryptedPath(path: string): string {
  const extension = extname(path).toLowerCase();
  const withoutExtension = ENCRYPTED_EXTENSIONS.includes(extension)
    ? path.slice(0, -extension.length)
    : `${path}.decrypted`;

  if (withoutExtension === path) {
    return uniquePath(`${path}.decrypted`);
  }

  return uniquePath(withoutExtension);
}

/** gpg overwrites silently; keep both files instead. */
export function uniquePath(candidate: string): string {
  if (!existsSync(candidate)) return candidate;

  const directory = dirname(candidate);
  const extension = extname(candidate);
  const name = basename(candidate, extension);

  for (let index = 2; index < 1_000; index += 1) {
    const next = join(directory, `${name} ${index}${extension}`);
    if (!existsSync(next)) return next;
  }

  return candidate;
}
