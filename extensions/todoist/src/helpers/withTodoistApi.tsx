import { getPreferenceValues, OAuth } from "@raycast/api";
import { OAuthService, withAccessToken } from "@raycast/utils";
import axios, { AxiosInstance } from "axios";

let todoistApi: AxiosInstance | null = null;

class TodoistClient extends OAuth.PKCEClient {
  override async authorize(request: OAuth.AuthorizationRequest | OAuth.AuthorizationOptions) {
    if ("url" in request) return super.authorize(request);

    // Let Raycast register the PKCE challenge, then keep consent on Todoist's app host.
    const response = await fetch(request.toURL(), { redirect: "manual", signal: AbortSignal.timeout(10000) });
    const location = response.headers.get("location");
    if (!location) throw new Error("Raycast could not start Todoist sign-in. Please try again.");
    const url = new URL(location);
    if (
      !["https://todoist.com", "https://app.todoist.com"].includes(url.origin) ||
      url.pathname !== "/oauth/authorize" ||
      url.searchParams.get("state") !== request.state ||
      url.searchParams.get("client_id") !== request.clientId ||
      url.searchParams.get("redirect_uri") !== "https://todoist.oauth-proxy.raycast.com/redirect"
    ) {
      throw new Error("Unexpected Todoist authorization redirect.");
    }
    url.hostname = "app.todoist.com";
    return super.authorize({ url: url.toString() });
  }
}

const client = new TodoistClient({
  redirectMethod: OAuth.RedirectMethod.Web,
  providerName: "Todoist",
  providerIcon: "todoist.png",
  providerId: "todoist",
  description: "Connect your Todoist account",
});

const { token } = getPreferenceValues<Preferences>();

export function createTodoistApi(token: string, timeout = 0) {
  return axios.create({
    timeout,
    baseURL: "https://api.todoist.com/api/v1",
    headers: { authorization: `Bearer ${token}` },
  });
}

export const todoist = new OAuthService({
  client,
  clientId: "9c06463da9ea494aa21fd881140b9dd4",
  scope: "data:read_write,data:delete,project:delete",
  authorizeUrl: "https://todoist.oauth-proxy.raycast.com/authorize",
  tokenUrl: "https://todoist.oauth-proxy.raycast.com/token",
  personalAccessToken: token || undefined,
  onAuthorize({ token }) {
    todoistApi = createTodoistApi(token);
  },
});

export const withTodoistApi = withAccessToken(todoist);

export function getTodoistApi() {
  if (!todoistApi) {
    throw new Error("getTodoistApi must be used when authenticated");
  }

  return todoistApi;
}
