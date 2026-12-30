import { Alert, confirmAlert, getPreferenceValues, LocalStorage, OAuth } from "@raycast/api";
import { showFailureToast } from "@raycast/utils";
import { fetchWithTimeout } from "./HttpClient";
import { withWorkerLock } from "./WorkerLock";

interface workspace {
  id: string;
  name: string;
  url: string;
}

interface User {
  id: string;
  workspace: workspace;
}

interface TokenOptions {
  allowUserInteraction?: boolean;
}

export const baseURI = "https://api.awork.com/api/v1";

const preferences = getPreferenceValues<Preferences>();

type TokenListener = () => void;
const tokenListeners = new Set<TokenListener>();

export const onTokenChange = (listener: TokenListener): (() => void) => {
  tokenListeners.add(listener);
  return () => tokenListeners.delete(listener);
};

const notifyTokenChanged = () => tokenListeners.forEach((l) => l());

export const client = new OAuth.PKCEClient({
  providerName: "awork",
  redirectMethod: OAuth.RedirectMethod.Web,
  description: "Connect your awork account...",
});

const getRequestOptions = (body: URLSearchParams): RequestInit => ({
  method: "POST",
  headers: {
    "Content-Type": "application/x-www-form-urlencoded",
    Authorization: `Basic ${btoa(preferences.clientId + ":" + preferences.clientSecret)}`,
  },
  body: body,
  redirect: "follow",
});

const showReauthorizeAlert = async () => {
  await confirmAlert({
    title: "Couldn't refresh token",
    message: "To continue using this extension please re-authorize.",
    primaryAction: {
      title: "Authorize",
      style: Alert.ActionStyle.Default,
      onAction: async () => {
        await client.removeTokens();
        await authorizeClient();
      },
    },
  });
};

const authorizeClient = async () => {
  if (await client.getTokens()) {
    console.log("Already logged in!");
    return await client.getTokens();
  }

  const authRequest = await client.authorizationRequest({
    endpoint: `${baseURI}/accounts/authorize`,
    clientId: preferences.clientId,
    scope: "offline_access",
    extraParameters: { clientSecret: preferences.clientSecret },
  });
  const { authorizationCode } = await client.authorize(authRequest);
  const body = new URLSearchParams();
  body.append("redirect_uri", authRequest.redirectURI);
  body.append("grant_type", "authorization_code");
  body.append("code", authorizationCode);
  body.append("code_verifier", authRequest.codeVerifier);

  await fetchWithTimeout(`${baseURI}/accounts/token`, getRequestOptions(body))
    .then(async (response) => {
      if (!response.ok) {
        throw new Error(`Unable to authorize: ${response.status} ${response.statusText}, ${await response.text()}`);
      } else {
        return await response.text();
      }
    })
    .then(async (result) => {
      const newTokens = <OAuth.TokenResponse>JSON.parse(result);
      try {
        await client.setTokens(newTokens);
        notifyTokenChanged();
      } catch {
        await confirmAlert({
          title: "Something went wrong",
          message: "Please try again.",
          primaryAction: {
            title: "Ok",
            style: Alert.ActionStyle.Default,
          },
        });
      }
    })
    .catch((error: Error) => console.error(error));
  if (await client.getTokens()) {
    console.log("Logged in successfully!");
    await getUserData();

    return await client.getTokens();
  }
};

// awork answered and turned the refresh token down. Anything else may succeed on a retry.
class RefreshRejected extends Error {}

export const refreshToken = async (options: TokenOptions = {}) => {
  const { allowUserInteraction = true } = options;
  const tokens = await client.getTokens();

  if (!tokens) {
    if (!allowUserInteraction) {
      return undefined;
    }
    return await authorizeClient();
  }

  const refresh = tokens.refreshToken;
  if (!refresh) {
    if (!allowUserInteraction) {
      return undefined;
    }
    await showReauthorizeAlert();
    return undefined;
  }

  try {
    await withWorkerLock("refresh", async (assertOwner) => {
      // A different command or widget may already have rotated this refresh token.
      const current = await client.getTokens();
      if (current?.refreshToken !== tokens.refreshToken || current?.accessToken !== tokens.accessToken) return;

      const body = new URLSearchParams({ grant_type: "refresh_token", refresh_token: refresh });
      const response = await fetchWithTimeout(`${baseURI}/accounts/token`, getRequestOptions(body), 15000);
      await assertOwner();
      if (!response.ok) {
        const message = `Unable to refresh token: ${response.status} ${response.statusText}`;
        throw [400, 401, 403].includes(response.status) ? new RefreshRejected(message) : new Error(message);
      }
      const result = (await response.json()) as OAuth.TokenResponse;
      const latest = await client.getTokens();
      if (latest?.refreshToken === refresh && latest.accessToken === tokens.accessToken) {
        await assertOwner();
        await client.setTokens(result);
      }
    });
    notifyTokenChanged();
  } catch (error) {
    // A timeout or server failure must never send a user through the token removal dialog.
    if (!(error instanceof RefreshRejected)) throw error;
    if (allowUserInteraction) await showReauthorizeAlert();
    return undefined;
  }

  if (allowUserInteraction && tokens.accessToken !== (await client.getTokens())?.accessToken) {
    console.log("Refreshed Token");
    await getUserData();
  }

  return await client.getTokens();
};

const getUserData = async () => {
  if (!(await client.getTokens())) await authorizeClient();
  if ((await client.getTokens())?.isExpired()) await refreshToken({ allowUserInteraction: true });

  let data: User;

  await fetchWithTimeout(`${baseURI}/users/me`, {
    method: "GET",
    headers: {
      Authorization: `Bearer ${(await client.getTokens())?.accessToken}`,
    },
    redirect: "follow",
  })
    .then((response) => {
      if (!response.ok) throw new Error(`HTTP error! status: ${response.status}`);
      return response.text();
    })
    .then(async (result) => {
      data = <User>JSON.parse(result);
      await LocalStorage.setItem("userId", data.id);
      await LocalStorage.setItem("URL", data.workspace.url);
    })
    .catch((error: Error) => {
      showFailureToast(error, { title: "Failed to fetch user data" });
      console.error(error);
    });
};

export const getTokens = async (options: TokenOptions = {}) => {
  const { allowUserInteraction = true } = options;
  const tokens = await client.getTokens();

  if (!tokens) {
    if (!allowUserInteraction) {
      return undefined;
    }
    console.log("Authorize Client");
    return await authorizeClient();
  } else if (tokens.isExpired()) {
    console.log("Refresh token");
    return await refreshToken({ allowUserInteraction });
  } else {
    return tokens;
  }
};

export const getWorkspaceUrl = async (): Promise<string> => {
  const storedTokens = await client.getTokens();
  const cachedUrl = await LocalStorage.getItem<string>("URL");

  // If tokens exist locally (even if expired/unrefreshable) and we have a cached URL,
  // return it immediately — the browser session may still be active.
  if (storedTokens && cachedUrl) return cachedUrl;

  // No tokens stored means the user is signed out; require a full sign-in.
  if (!(await getTokens())) {
    throw new Error("Please sign in to your awork workspace and try again.");
  }

  await getUserData();
  const url = await LocalStorage.getItem<string>("URL");

  if (!url) {
    throw new Error("Couldn't determine your awork workspace URL. Please try again.");
  }

  return url;
};
