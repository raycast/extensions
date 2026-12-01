import { CREDENTIAL_FAILURE } from "@/modules/boxd/lib/auth/constants";
import type { CredentialErrorKind } from "@/modules/boxd/types/auth";

export class CredentialError extends Error {
  readonly kind: CredentialErrorKind;

  constructor(kind: CredentialErrorKind) {
    const failure = CREDENTIAL_FAILURE[kind];
    super(failure.message);
    this.name = "CredentialError";
    this.kind = kind;
  }
}
