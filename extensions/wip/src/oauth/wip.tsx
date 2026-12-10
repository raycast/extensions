import { OAuth, getPreferenceValues, showToast, Toast } from "@raycast/api";
import fetch from "node-fetch";
import { Todo, User, Project } from "../types";
import * as crypto from "crypto";
import fs from "fs";
import path from "path";
import { fileTypeFromBuffer } from "file-type";
import mime from "mime-types";

const preferences = getPreferenceValues();
const environment = preferences.environment;

let clientId: string;
let oauthUrl: string;
let apiUrl: string;

if (environment === "development") {
  clientId = "RUe8R2Q4fS5t0LR16EewRRXpcWHaIWaSfLMT-nQd2Wk";
  oauthUrl = "http://wip.test:3000";
  apiUrl = "http://api.wip.test:3000/v1";
} else {
  clientId = "THXW84IpDZ58z9eYYCs3OcrG-vAwY6nUme1Ta4ckEHE";
  oauthUrl = "https://wip.co";
  apiUrl = "https://api.wip.co/v1";
}

const client = new OAuth.PKCEClient({
  redirectMethod: OAuth.RedirectMethod.Web,
  providerName: "WIP",
  providerIcon: "icon.png",
  providerId: "wip",
  description: "Connect your WIP account",
});

// Authorization

export class SignInRequired extends Error {}

export async function signIn(): Promise<void> {
  await client.removeTokens();
  await authorize();
}

// Widgets can't open the authorization view on their own, so only reuse or refresh stored tokens.
export async function authorizeInBackground(): Promise<void> {
  const tokenSet = await client.getTokens();
  if (!tokenSet?.accessToken) throw new SignInRequired();
  if (tokenSet.refreshToken && tokenSet.isExpired()) {
    await client.setTokens(await refreshTokens(tokenSet.refreshToken));
  }
}

export async function authorize(): Promise<void> {
  const tokenSet = await client.getTokens();
  if (tokenSet?.accessToken) {
    if (tokenSet.refreshToken && tokenSet.isExpired()) {
      try {
        await client.setTokens(await refreshTokens(tokenSet.refreshToken));
      } catch (error) {
        // Refresh failed, clear tokens and start fresh
        console.log("Token refresh failed, clearing tokens:", error);
        await client.setTokens({} as OAuth.TokenResponse);
        await showToast({
          style: Toast.Style.Failure,
          title: "Session expired",
          message: "Please run the command again to re-authenticate",
        });
        return;
      }
    }
    return;
  }

  try {
    const authRequest = await client.authorizationRequest({
      endpoint: `${oauthUrl}/oauth/authorize`,
      clientId: clientId,
      scope: "",
    });
    const { authorizationCode } = await client.authorize(authRequest);
    await client.setTokens(await fetchTokens(authRequest, authorizationCode));
  } catch (error) {
    // OAuth flow failed, show helpful message
    console.log("OAuth flow failed:", error);
    await showToast({
      style: Toast.Style.Failure,
      title: "Authentication failed",
      message: "Please try running the command again",
    });
    throw error; // Re-throw so command knows auth failed
  }
}

export async function fetchTokens(
  authRequest: OAuth.AuthorizationRequest,
  authCode: string,
): Promise<OAuth.TokenResponse> {
  const params = new URLSearchParams();
  params.append("client_id", clientId);
  params.append("code", authCode);
  params.append("code_verifier", authRequest.codeVerifier);
  params.append("grant_type", "authorization_code");
  params.append("redirect_uri", authRequest.redirectURI);

  const response = await fetch(`${oauthUrl}/oauth/token`, { method: "POST", body: params });
  if (!response.ok) {
    const errorText = await response.text();
    console.error("fetch tokens error:", errorText);

    // Parse the error to provide better messaging
    try {
      const errorData = JSON.parse(errorText);
      if (errorData.error === "invalid_grant") {
        // This usually means the auth code expired or was already used
        throw new Error("Authorization expired. Please try again.");
      }
    } catch {
      // Ignore parse errors, use original error
    }

    throw new Error(response.statusText);
  }
  return (await response.json()) as OAuth.TokenResponse;
}

async function refreshTokens(refreshToken: string): Promise<OAuth.TokenResponse> {
  const params = new URLSearchParams();
  params.append("client_id", clientId);
  params.append("refresh_token", refreshToken);
  params.append("grant_type", "refresh_token");

  const response = await fetch(`${oauthUrl}/oauth/token`, { method: "POST", body: params });
  if (!response.ok) {
    console.error("refresh tokens error:", await response.text());
    if (response.status === 400 || response.status === 401) throw new SignInRequired();
    throw new Error(response.statusText);
  }

  const tokenResponse = (await response.json()) as OAuth.TokenResponse;
  tokenResponse.refresh_token = tokenResponse.refresh_token ?? refreshToken;
  return tokenResponse;
}

// Simple helper to handle auth errors
async function handleUnauthorized(): Promise<void> {
  console.log("Authentication failed, clearing tokens");

  try {
    await client.setTokens({} as OAuth.TokenResponse);
  } catch (error) {
    console.log("Failed to clear tokens:", error);
  }

  await showToast({
    style: Toast.Style.Failure,
    title: "Authentication expired",
    message: "Please run the command again to re-authenticate",
  });
}

export async function fetchUser(): Promise<User> {
  const response = await fetch(`${apiUrl}/users/me.json`, {
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${(await client.getTokens())?.accessToken}`,
    },
  });

  if (response.status === 401) {
    await handleUnauthorized();
  }

  if (!response.ok) {
    console.error("fetch user error:", await response.text(), "URL:", response.url);
    throw new Error(response.statusText);
  }

  return (await response.json()) as User;
}

interface StreakResponse {
  streak: number;
  best_streak: number;
  streaking: boolean;
}

export async function fetchStreak(): Promise<StreakResponse> {
  const response = await fetch(`${apiUrl}/users/me.json`, {
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${(await client.getTokens())?.accessToken}`,
    },
  });

  if (response.status === 401) {
    await handleUnauthorized();
  }

  if (!response.ok) {
    console.error("fetch streak error:", await response.text(), "URL:", response.url);
    throw new Error(response.statusText);
  }

  return (await response.json()) as StreakResponse;
}

export interface StreakSummary {
  streak: number;
  bestStreak: number;
  streaking: boolean;
  todayCount: number;
  url: string;
}

async function fetchInBackground<T>(path: string): Promise<T> {
  const response = await fetch(`${apiUrl}${path}`, {
    headers: { Authorization: `Bearer ${(await client.getTokens())?.accessToken}` },
  });
  if (response.status === 401) throw new SignInRequired();
  if (!response.ok) throw new Error(response.statusText);
  return (await response.json()) as T;
}

// The API counts todos from an ISO 8601 timestamp in the user's WIP time zone.
function startOfTodayIn(timeZone: string, now = new Date()): string {
  const formatDay = new Intl.DateTimeFormat("en-CA", { timeZone });
  const today = formatDay.format(now);
  let end = now.getTime();
  let start = end - 48 * 60 * 60 * 1000;

  // Find the first instant of today, even if clocks change or skip midnight.
  while (end - start > 1) {
    const mid = Math.floor((start + end) / 2);
    if (formatDay.format(mid) === today) end = mid;
    else start = mid;
  }

  return new Date(end).toISOString();
}

export async function fetchStreakSummary(): Promise<StreakSummary> {
  const user = await fetchInBackground<User>("/users/me.json");
  const params = new URLSearchParams({ since: startOfTodayIn(user.time_zone), limit: "1" });
  const today = await fetchInBackground<{ total_count: number }>(`/users/me/todos.json?${params}`);

  return {
    streak: user.streak,
    bestStreak: user.best_streak,
    streaking: user.streaking,
    todayCount: today.total_count,
    url: user.url,
  };
}

export async function fetchTodos(searchQuery: string = ""): Promise<Todo[]> {
  const params = new URLSearchParams();
  params.append("query", searchQuery);

  const response = await fetch(`${apiUrl}/users/me/todos.json?` + params.toString(), {
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${(await client.getTokens())?.accessToken}`,
    },
  });

  if (response.status === 401) {
    await handleUnauthorized();
  }

  if (!response.ok) {
    console.error("fetch items error:", await response.text());
    throw new Error(response.statusText);
  }

  const jsonResponse = (await response.json()) as { data: Todo[] };
  return jsonResponse.data;
}

export async function fetchProjects(): Promise<Project[]> {
  const response = await fetch(`${apiUrl}/users/me/projects.json?limit=100`, {
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${(await client.getTokens())?.accessToken}`,
    },
  });

  if (response.status === 401) {
    await handleUnauthorized();
  }

  if (!response.ok) {
    console.error("fetch items error:", await response.text());
    throw new Error(response.statusText);
  }

  const jsonResponse = (await response.json()) as { data: Project[] };
  return jsonResponse.data;
}

export async function createTodo(todoText: string, filePaths: string[] = []): Promise<void> {
  console.log("Received file paths:", filePaths); // Log received file paths
  const attachments = await Promise.all(
    filePaths.map(async (filePath) => {
      if (!fs.existsSync(filePath)) {
        console.error("File does not exist:", filePath);
        throw new Error("File does not exist");
      }
      const fileBuffer = fs.readFileSync(filePath);
      const checksum = crypto.createHash("md5").update(fileBuffer).digest("base64");
      const fileName = path.basename(filePath);
      const fileSize = fileBuffer.length;
      const fileTypeResult = await fileTypeFromBuffer(fileBuffer);
      const fileType = fileTypeResult?.mime || mime.lookup(filePath) || "application/octet-stream";

      const { url, signed_id, method, headers } = await createUpload(fileName, fileSize, checksum, fileType);

      console.log("Presigned URL", url);
      console.log("Signed ID", signed_id);
      console.log("Method", method);
      console.log("Headers", headers);

      const fileResponse = await fetch(url, {
        method: method,
        headers: headers,
        body: fileBuffer,
      });
      console.log("File upload response:", await fileResponse.text()); // Log file upload response

      if (!fileResponse.ok) {
        console.error("File upload error:", await fileResponse.text());
        throw new Error(fileResponse.statusText);
      }

      return signed_id;
    }),
  );

  const params = new URLSearchParams();
  params.append("body", todoText);
  attachments.forEach((attachment) => params.append("attachments[]", attachment));

  const response = await fetch(`${apiUrl}/todos`, {
    method: "POST",
    headers: {
      "Content-Type": "application/x-www-form-urlencoded",
      Authorization: `Bearer ${(await client.getTokens())?.accessToken}`,
    },
    body: params,
  });

  if (!response.ok) {
    console.error("create todo error:", await response.text());
    throw new Error(response.statusText);
  }
}

export async function createUpload(
  filename: string,
  byteSize: number,
  checksum: string,
  contentType: string,
): Promise<{ url: string; signed_id: string; method: string; headers: Record<string, string> }> {
  const response = await fetch(`${apiUrl}/uploads`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${(await client.getTokens())?.accessToken}`,
    },
    body: JSON.stringify({
      filename: filename,
      byte_size: byteSize,
      checksum: checksum,
      content_type: contentType,
    }),
  });

  if (!response.ok) {
    console.error("createUpload error:", await response.text());
    throw new Error(response.statusText);
  }

  return (await response.json()) as { url: string; signed_id: string; method: string; headers: Record<string, string> };
}
