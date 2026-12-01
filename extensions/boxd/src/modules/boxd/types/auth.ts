import type { ReactElement } from "react";

export const CredentialErrorKind = {
  MissingApiKey: "missing-api-key",
  ApiUnreachable: "api-unreachable",
  InvalidApiKey: "invalid-api-key",
} as const;

export type CredentialErrorKind =
  (typeof CredentialErrorKind)[keyof typeof CredentialErrorKind];

/** Result of {@link useAuth}. */
export type AuthResult = Readonly<{
  isVerified: boolean;
  error: Error | undefined;
  isLoading: boolean;
  revalidate: () => void;
}>;

export type AuthGateProps = Readonly<{
  /** Loading shell while credentials are checked; should match the command root view. */
  view: "list" | "form";
  children: ReactElement;
}>;
