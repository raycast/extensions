import type { CredentialCheck } from "../agents/credential-check.ts";
import {
  readAntigravityAccountKey,
  readAntigravityOAuthCredentials,
  type AntigravityOAuthCredentials,
} from "./auth.ts";
import { AntigravityProbeError, detectProcessInfo } from "./probe.ts";

/** Resolves true only when the probe positively found no language server; any other outcome is false. */
async function languageServerStopped(detect: () => Promise<unknown>): Promise<boolean> {
  return detect().then(
    () => false,
    (error: unknown) => error instanceof AntigravityProbeError && error.code === "not_running",
  );
}

/**
 * A running language server may be signed in to a different account than the CLI's stored OAuth sign-in,
 * and its process (pid, CSRF token) can't tell us which. So the stored sign-in only vouches for the
 * account while no language server is running; otherwise the account stays unverified.
 */
export const checkAntigravityCredentials = async (
  detect: () => Promise<unknown> = detectProcessInfo,
  readCredentials: () => Promise<AntigravityOAuthCredentials | null> = readAntigravityOAuthCredentials,
): Promise<CredentialCheck> => {
  const account = (await languageServerStopped(detect)) ? await readAntigravityAccountKey(readCredentials) : null;
  return account ? { status: "authenticated", key: JSON.stringify(["oauth", account]) } : { status: "unverified" };
};
