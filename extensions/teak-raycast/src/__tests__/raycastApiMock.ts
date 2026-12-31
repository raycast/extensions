const localItems = new Map<string, string>();
export const raycastLocalStorageMock = {
  getItem: (key: string) => Promise.resolve(localItems.get(key)),
  setItem: (key: string, value: string) => {
    localItems.set(key, value);
    return Promise.resolve();
  },
  removeItem: (key: string) => {
    localItems.delete(key);
    return Promise.resolve();
  },
  allItems: () => Promise.resolve(Object.fromEntries(localItems)),
};
export const seedTeakSignIn = ({
  accessToken = "saved",
  expired = false,
  ownerId = "user_1",
}: { accessToken?: string; expired?: boolean; ownerId?: string } = {}) =>
  raycastLocalStorageMock.setItem(
    "teak.oauth.credentials:https://teakvault.com/api",
    JSON.stringify({
      accessToken,
      refreshToken: "saved-refresh",
      expiresAt: expired ? 0 : Date.now() + 3_600_000,
      origin: "https://teakvault.com/api",
      issuer: "https://scholarly-hay-77.authkit.app",
      clientId: "client_01M47GV3CYKFW0H78W0XYKGTM5",
      ownerId,
    }),
  );

interface RaycastApiMockOverrides {
  oauthClient?: new (...args: unknown[]) => unknown;
}

export const createRaycastApiMock = (
  isDevelopment: boolean,
  overrides: RaycastApiMockOverrides = {},
) => ({
  environment: { isDevelopment },
  LocalStorage: raycastLocalStorageMock,
  OAuth: {
    PKCEClient: overrides.oauthClient ?? class {},
    RedirectMethod: { App: "app", AppURI: "appURI", Web: "web" },
  },
});
