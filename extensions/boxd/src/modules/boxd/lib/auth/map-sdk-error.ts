import { APIConnectionError, AuthenticationError } from "@boxd-sh/sdk";
import { CredentialError } from "@/modules/boxd/lib/auth/credential-error";
import { CredentialErrorKind } from "@/modules/boxd/types/credentials";

/**
 * Maps auth/connection failures from {@link boxdClient} into
 * {@link CredentialError}; rethrows other SDK and application errors unchanged.
 */
export function mapSdkInvokeError(cause: unknown): never {
  if (cause instanceof AuthenticationError) {
    throw new CredentialError(CredentialErrorKind.InvalidApiKey);
  }
  if (cause instanceof APIConnectionError) {
    throw new CredentialError(CredentialErrorKind.ApiUnreachable);
  }

  throw cause;
}
