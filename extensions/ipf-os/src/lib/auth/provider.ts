export interface AuthSession {
  accessToken: string;
  refreshToken: string;
  accessTokenExpiresAt: string;
  refreshTokenExpiresAt: string;
  subject: string;
  email: string;
  role: string;
}

export interface AuthProvider {
  getAccessToken(interactive?: boolean): Promise<string>;
  invalidateAccessToken(accessToken: string): Promise<void>;
  getSession(): Promise<AuthSession>;
  getCachedSession(options?: { throwOnRefreshError?: boolean }): Promise<AuthSession | undefined>;
  signOut(): Promise<void>;
}
