import { SignInError } from "./sign-in-error";
import { getPreferenceValues, LocalStorage, OAuth } from "@raycast/api";
import { createHash } from "node:crypto";
import { normalizeBaseUrl } from "./base-url";
import { clearPreferences } from "./preferences";
import { OAuthSession, OAuthStore } from "./oauth-session";

// Public PKCE client; no client secret belongs in the extension.
export const RAYCAST_OAUTH_CLIENT_ID = "47ded4f9-3536-48a5-ba62-55723f682eea";
const AUTH_SERVER = "https://dedttuquljamrzagcmwd.supabase.co/auth/v1";
let session: OAuthSession | undefined;

function oauthSession(): OAuthSession {
  if (!session) {
    const client = new OAuth.PKCEClient({
      redirectMethod: OAuth.RedirectMethod.Web,
      providerName: "ToneClone",
      providerId: "toneclone-native",
      providerIcon: "toneclone-icon.png",
      description:
        "Sign in to write, rewrite, manage Knowledge Cards and prompts, and add training samples with ToneClone.",
    });
    session = new OAuthSession(client as unknown as OAuthStore, {
      clientId: RAYCAST_OAUTH_CLIENT_ID,
      authorizeUrl: AUTH_SERVER + "/oauth/authorize",
      tokenUrl: AUTH_SERVER + "/oauth/token",
    });
  }
  return session;
}

export function validateApiKey(apiKey: string): boolean {
  return apiKey.trim().startsWith("tc_") && apiKey.trim().length > 10;
}

let pending: Promise<string> | undefined;
export function authorize(): Promise<string> {
  if (!pending)
    pending = resolveCredential().finally(() => {
      pending = undefined;
    });
  return pending;
}

async function resolveCredential(): Promise<string> {
  const preferences = getPreferenceValues<Preferences>();
  const key = preferences.apiKey?.trim();
  if (!key && normalizeBaseUrl(preferences.apiUrl) !== "https://api.toneclone.ai") {
    throw new SignInError("Browser sign-in is available for api.toneclone.ai. Use an API key for a custom API URL.");
  }
  const token = key || (await oauthSession().authorize());
  // Account identity is used only to discard local selections, never as authorization.
  // Hash API keys; never persist credentials in LocalStorage.
  let identity = "key:" + createHash("sha256").update(token).digest("hex");
  if (!key) {
    try {
      const claims = JSON.parse(Buffer.from(token.split(".")[1], "base64url").toString());
      if (typeof claims.sub === "string") identity = "oauth:" + claims.sub;
    } catch {
      /* opaque tokens get a credential-specific cache identity */
    }
  }
  const previous = await LocalStorage.getItem<string>("toneclone-auth-identity");
  if (preferences.rememberSelections === false && previous === identity) await clearPreferences();
  if (previous !== identity) {
    if (!key) {
      // A new browser account may return before the web app finishes creating
      // its backend record. Use the normal idempotent account bootstrap first.
      let response: Response;
      try {
        response = await fetch(normalizeBaseUrl(preferences.apiUrl) + "/user", {
          headers: { Authorization: `Bearer ${token}` },
          signal: AbortSignal.timeout(30_000),
          redirect: "error",
        });
      } catch {
        throw new SignInError("Unable to finish ToneClone account setup. Please try again.");
      }
      if (response.status === 401) {
        // signOut() waits on this bootstrap. Don't wait on ourselves or discard a newer session.
        await oauthSession().discardRejected(token);
        throw new SignInError("Sign-in expired or was rejected. Sign in to ToneClone again.");
      }
      if (!response.ok) throw new SignInError("Unable to finish ToneClone account setup. Please try again.");
    }
    await clearPreferences();
    await LocalStorage.setItem("toneclone-auth-identity", identity);
  }
  return token;
}

export async function signOut(): Promise<void> {
  oauthSession().cancelLogin();
  try {
    await pending;
  } catch {
    /* cancelled login */
  }
  await oauthSession().signOut();
  await LocalStorage.removeItem("toneclone-api-key"); // Remove legacy stored keys.
  await LocalStorage.removeItem("toneclone-auth-identity");
  await clearPreferences();
  if (getPreferenceValues<Preferences>().apiKey?.trim()) {
    throw new SignInError("To disconnect an API key, remove it in ToneClone extension preferences.");
  }
}

export async function rejectCredential(token: string): Promise<void> {
  if (getPreferenceValues<Preferences>().apiKey?.trim()) return;
  if (await oauthSession().discardRejected(token)) {
    await LocalStorage.removeItem("toneclone-auth-identity");
    await clearPreferences();
  }
}
