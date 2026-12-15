export const CredentialErrorKind = {
  MissingApiKey: "missing-api-key",
  ApiUnreachable: "api-unreachable",
  InvalidApiKey: "invalid-api-key",
} as const;

export type CredentialErrorKind =
  (typeof CredentialErrorKind)[keyof typeof CredentialErrorKind];
