/** Signed in; `key` identifies the account for the cache and is never the credential itself. */
interface Authenticated {
  status: "authenticated";
  key: string;
}

/** What a provider's sign-in check found before usage is fetched. */
export type CredentialCheck = Authenticated | { status: "signed_out" } | { status: "unverified" };
