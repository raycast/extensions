type TokenStore = {
  getTokens: () => Promise<{ accessToken?: string } | undefined>;
  removeTokens: () => Promise<void>;
};

/**
 * Clears the stored Google tokens before an explicit sign-in from the widget.
 * `authorize()` reuses a stored access token that hasn't reached its expiry, even when Google has revoked it and the
 * widget got a 401. Removing it first makes sign-in open the Google consent screen and store fresh tokens.
 */
export async function discardStoredTokensForSignIn(store: TokenStore) {
  const tokens = await store.getTokens();
  if (tokens?.accessToken) await store.removeTokens();
}
