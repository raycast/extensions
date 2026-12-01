import { checkAccount } from "@/modules/boxd/lib/auth/check-account";
import { CredentialError } from "@/modules/boxd/lib/auth/credential-error";
import { boxdApiBaseUrl, boxdApiKey } from "@/modules/boxd/lib/config";
import { CredentialErrorKind } from "@/modules/boxd/types/auth";

/** Validates API key and base URL via `account.get()`. */
export async function ensureCredentials(): Promise<void> {
  const apiKey = boxdApiKey();
  const apiBaseUrl = boxdApiBaseUrl();

  if (apiKey.length === 0) {
    throw new CredentialError(CredentialErrorKind.MissingApiKey);
  }

  await checkAccount(apiKey, apiBaseUrl);
}
