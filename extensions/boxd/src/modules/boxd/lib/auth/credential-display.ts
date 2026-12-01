import {
  CREDENTIAL_FAILURE,
  CREDENTIAL_UNKNOWN_TITLE,
} from "@/modules/boxd/lib/auth/constants";
import { CredentialError } from "@/modules/boxd/lib/auth/credential-error";
import { CredentialErrorKind } from "@/modules/boxd/types/auth";

export function credentialErrorTitle(error: Error): string {
  if (error instanceof CredentialError) {
    return CREDENTIAL_FAILURE[error.kind].title;
  }
  return CREDENTIAL_UNKNOWN_TITLE;
}

export function credentialErrorOpensPreferences(error: Error): boolean {
  if (!(error instanceof CredentialError)) {
    return false;
  }
  return (
    error.kind === CredentialErrorKind.MissingApiKey ||
    error.kind === CredentialErrorKind.InvalidApiKey
  );
}
