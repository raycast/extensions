/**
 * Returns true if the given token matches the token OpenCode is logged in with.
 * Callers read the OpenCode token once and pass it in, since reading it can start a sqlite3 process.
 */
export function isOpenCodeActiveToken(token: string, openCodeToken: string | null): boolean {
  if (!token || !openCodeToken) return false;
  return token.trim() === openCodeToken.trim();
}
