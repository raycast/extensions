import { CREDENTIAL_FAILURE } from "@/modules/boxd/lib/auth/constants";
import type { CredentialErrorKind } from "@/modules/boxd/types/credentials";

export class CredentialError extends Error {
  readonly kind: CredentialErrorKind;

  constructor(kind: CredentialErrorKind) {
    const copy = CREDENTIAL_FAILURE[kind];
    super(copy.message);
    this.name = "CredentialError";
    this.kind = kind;
  }
}

export function credentialFailureFrom(
  error: Error | undefined,
): CredentialError | undefined {
  if (error instanceof CredentialError) {
    return error;
  }
  return undefined;
}
