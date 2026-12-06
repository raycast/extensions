import { CredentialErrorKind } from "@/modules/boxd/types/credentials";
import type { CredentialErrorKind as CredentialErrorKindValue } from "@/modules/boxd/types/credentials";

export type CredentialFailureCopy = Readonly<{
  title: string;
  message: string;
}>;

export const CREDENTIAL_FAILURE: Record<
  CredentialErrorKindValue,
  CredentialFailureCopy
> = {
  [CredentialErrorKind.MissingApiKey]: {
    title: "API Key Required",
    message: "Set your API key in preferences.",
  },
  [CredentialErrorKind.InvalidApiKey]: {
    title: "Invalid API Key",
    message: "Check your API key in preferences.",
  },
  [CredentialErrorKind.ApiUnreachable]: {
    title: "Cannot Reach API",
    message: "Check API Base URL in preferences.",
  },
};

export const CREDENTIAL_UNKNOWN_TITLE = "Cannot Connect";
