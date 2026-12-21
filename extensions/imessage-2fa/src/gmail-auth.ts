import { Icon, LocalStorage, OAuth } from "@raycast/api";
import { auth, gmail } from "@googleapis/gmail";
import { randomUUID } from "crypto";
import fetch from "node-fetch";

export interface GmailAccount {
  id: string;
  // Only missing while identifying a login from the original single-account extension.
  email?: string;
}

const PREFIX = "gmail-account:";
const LEGACY_ID = "google";

export function clientFor({ id, email }: GmailAccount) {
  return new OAuth.PKCEClient({
    redirectMethod: OAuth.RedirectMethod.AppURI,
    providerName: email ? `Google (${email})` : "Google",
    providerIcon: Icon.Link,
    providerId: id,
    description: "Connect a Gmail account to find verification codes and sign-in links.",
  });
}

// Only addresses and opaque IDs live here. Raycast's OAuth store owns every token.
export async function savedAccounts(): Promise<GmailAccount[]> {
  const accounts: GmailAccount[] = [];
  const items = await LocalStorage.allItems();
  for (const [key, email] of Object.entries(items)) {
    if (!key.startsWith(PREFIX) || typeof email !== "string") continue;
    // Each mailbox checks its own tokens independently on its first read.
    accounts.push({ id: key.slice(PREFIX.length), email });
  }
  const legacy = { id: LEGACY_ID };
  if (!accounts.some((a) => a.id === LEGACY_ID) && (await clientFor(legacy).getTokens())) {
    accounts.unshift(legacy);
  }
  return accounts;
}

export function rememberAddress(id: string, email: string) {
  return LocalStorage.setItem(PREFIX + id, email);
}

export function forgetAddress(id: string) {
  return LocalStorage.removeItem(PREFIX + id);
}

export class SignInRequired extends Error {}
export class SignedOut extends Error {}
export class AccountError extends Error {}

async function exchange(clientId: string, fields: Record<string, string>): Promise<OAuth.TokenResponse> {
  const response = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    body: new URLSearchParams({ client_id: clientId, ...fields }).toString(),
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    timeout: 12000,
    redirect: "error",
  });
  const result = await response.json();
  if (!response.ok || !result.access_token) {
    if (result.error === "invalid_grant" && fields.refresh_token) throw new SignInRequired();
    if (result.error === "invalid_client" || result.error === "unauthorized_client") {
      throw new AccountError("Check the Gmail OAuth Client ID in extension settings.");
    }
    throw new Error("Google could not complete authorization.");
  }
  return result;
}

function mailbox(accessToken: string) {
  // Refresh in one place using Raycast’s expiry check. The SDK only needs the current access token.
  const credentials = new auth.OAuth2();
  credentials.setCredentials({ access_token: accessToken });
  return gmail({ version: "v1", auth: credentials, timeout: 10000, retry: false });
}

export async function profile(api: ReturnType<typeof mailbox>): Promise<string> {
  const { data } = await api.users.getProfile({ userId: "me", fields: "emailAddress" });
  const address = data.emailAddress?.trim().toLowerCase();
  if (!address) throw new AccountError("Could not identify the Gmail address. Try again.");
  return address;
}

// This is the only interactive path. Never let a timer open the browser.
export async function connectAccount(clientId: string, accounts: GmailAccount[], previous?: GmailAccount) {
  const id = previous?.id ?? `google-${randomUUID()}`;
  const client = clientFor(previous ?? { id });
  const request = await client.authorizationRequest({
    endpoint: "https://accounts.google.com/o/oauth2/v2/auth",
    clientId,
    scope: "https://www.googleapis.com/auth/gmail.readonly",
    extraParameters: { access_type: "offline", prompt: "select_account consent" },
  });
  const { authorizationCode } = await client.authorize(request);
  const tokens = await exchange(clientId, {
    code: authorizationCode,
    code_verifier: request.codeVerifier,
    grant_type: "authorization_code",
    redirect_uri: request.redirectURI,
  });

  // Verify the identity before touching any existing login, even on reconnect.
  const email = await profile(mailbox(tokens.access_token));
  if (previous?.email && previous.email !== email) {
    throw new AccountError(`Choose ${previous.email} to reconnect that inbox.`);
  }
  if (accounts.some((a) => a.id !== id && a.email === email)) {
    throw new AccountError(`${email} is already listed. Use Reconnect if needed.`);
  }
  if (!tokens.refresh_token) throw new AccountError("Google did not grant lasting access. Try signing in again.");
  const account = { id, email };
  await rememberAddress(id, email);
  try {
    await clientFor(account).setTokens(tokens);
  } catch (error) {
    if (!previous?.email) await forgetAddress(id);
    throw error;
  }
  return account;
}

// A lost connection or a Google outage must never clear a saved login.
export async function openMailbox(clientId: string, account: GmailAccount, forceRefresh = false) {
  const client = clientFor(account);
  const tokens = await client.getTokens();
  if (!tokens?.accessToken) throw new SignedOut();
  if (!forceRefresh && !tokens.isExpired()) return mailbox(tokens.accessToken);
  if (!tokens.refreshToken) throw new SignInRequired();
  const refreshed = await exchange(clientId, {
    grant_type: "refresh_token",
    refresh_token: tokens.refreshToken,
  });
  refreshed.refresh_token ??= tokens.refreshToken;
  // A logout in Raycast Settings may have happened during the network request.
  if ((await client.getTokens())?.accessToken !== tokens.accessToken) throw new SignedOut();
  await client.setTokens(refreshed);
  return mailbox(refreshed.access_token);
}
