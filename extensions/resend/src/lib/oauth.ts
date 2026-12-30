import { OAuth, getPreferenceValues } from "@raycast/api";
import { withAccessToken, OAuthService, WithAccessTokenComponentOrFn } from "@raycast/utils";
import type { ComponentType, FunctionComponent } from "react";
import { Resend } from "resend";

const { api_key } = getPreferenceValues<Preferences>();
const clientId = "161e7b77-a7ec-4cda-b186-29e2060a8d74";
let resend: Resend | null = null;

const client = new OAuth.PKCEClient({
  redirectMethod: OAuth.RedirectMethod.Web,
  providerName: "Resend",
  providerIcon: "resend-extension_icon.png",
  providerId: "resend",
  description: "Connect your Resend account",
});

const provider = new OAuthService({
  client,
  clientId: clientId,
  scope: "full_access",
  authorizeUrl: "https://api.resend.com/oauth/authorize",
  tokenUrl: "https://api.resend.com/oauth/token",
  personalAccessToken: api_key,
  onAuthorize({ token }) {
    resend = new Resend(token);
  },
});

export function withResend<T>(component: ComponentType<T>): FunctionComponent<T>;
export function withResend<T, U>(fn: (input: T) => Promise<U> | U): (input: T) => Promise<U>;
export function withResend(Component: WithAccessTokenComponentOrFn) {
  return withAccessToken(provider)(Component);
}

// Widgets run in the background, where interactive OAuth throws, so they only use stored credentials.
export async function getWidgetResend(): Promise<Resend | null> {
  if (api_key) return new Resend(api_key);

  const tokens = await client.getTokens();
  if (!tokens?.accessToken) return null;
  if (!tokens.isExpired()) return new Resend(tokens.accessToken);
  if (!tokens.refreshToken) return null;

  try {
    return new Resend(await provider.authorize());
  } catch {
    return null;
  }
}

export async function signInToResend() {
  await provider.authorize();
}

export function getResend() {
  if (!resend) {
    throw new Error("No Resend client initialized");
  }

  return resend;
}
