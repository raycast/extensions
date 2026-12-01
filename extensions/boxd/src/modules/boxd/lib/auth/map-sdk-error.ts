import { APIConnectionError, AuthenticationError } from "@boxd-sh/sdk";
import { CredentialError } from "@/modules/boxd/lib/auth/credential-error";
import { CredentialErrorKind } from "@/modules/boxd/types/credentials";

/** Maps SDK failures from {@link boxdClient} calls into {@link CredentialError}. */
export function toCredentialError(cause: unknown): CredentialError {
  if (cause instanceof AuthenticationError) {
    return new CredentialError(CredentialErrorKind.InvalidApiKey);
  }
  if (cause instanceof APIConnectionError) {
    return new CredentialError(CredentialErrorKind.ApiUnreachable);
  }
  return new CredentialError(CredentialErrorKind.ApiUnreachable);
}
