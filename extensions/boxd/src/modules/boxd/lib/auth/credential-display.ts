import {
  CREDENTIAL_FAILURE,
  CREDENTIAL_UNKNOWN_TITLE,
} from "@/modules/boxd/lib/auth/constants";
import { CredentialError } from "@/modules/boxd/lib/auth/credential-error";
import { CredentialErrorKind } from "@/modules/boxd/types/credentials";

export function credentialFailureTitle(failure: CredentialError): string {
  return CREDENTIAL_FAILURE[failure.kind].title;
}

export function credentialFailureOpensPreferences(
  failure: CredentialError,
): boolean {
  return (
    failure.kind === CredentialErrorKind.MissingApiKey ||
    failure.kind === CredentialErrorKind.InvalidApiKey
  );
}

export function credentialFailureTitleFromError(error: Error): string {
  if (error instanceof CredentialError) {
    return credentialFailureTitle(error);
  }
  return CREDENTIAL_UNKNOWN_TITLE;
}

export function credentialFailureOpensPreferencesFromError(
  error: Error,
): boolean {
  if (!(error instanceof CredentialError)) {
    return false;
  }
  return credentialFailureOpensPreferences(error);
}
