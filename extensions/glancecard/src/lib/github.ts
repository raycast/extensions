// GitHub access: Raycast's GitHub sign-in, or a personal access token from the preferences.
// Every request goes through glancecard's own client, so the cards read GitHub exactly as the
// Action does.
import { getPreferenceValues } from "@raycast/api";
import { OAuthService, getAccessToken } from "@raycast/utils";
import { createClient, type Client } from "glancecard";

const preferences = getPreferenceValues<Preferences>();

// Public data only: the cards are built to be published, and glancecard refuses private
// repositories unless told otherwise.
export const github = OAuthService.github({
  personalAccessToken: preferences.personalAccessToken || undefined,
  scope: "read:user",
});

// Writing is a second sign-in, asked for only when the viewer lets the extension commit their setup:
// public repositories (the profile repository is public, or GitHub does not show it) and their
// workflow files. A token in the preferences writes instead, when it is allowed to.
const writer = OAuthService.github({
  providerId: "github-write",
  description: "Let Glancecard commit its workflow and your card to your profile repository",
  scope: "public_repo workflow",
});

/** Whether writing uses the preferences' token rather than the write sign-in. */
export const writesWithToken = Boolean(preferences.personalAccessToken?.trim());

/** A token that can write: the preferences' own, or the write sign-in, asked for now when missing. */
export async function writeToken(): Promise<string> {
  return writesWithToken ? (preferences.personalAccessToken ?? "").trim() : writer.authorize();
}

/** Forgets the write sign-in, so the next commit asks for it again. */
export const forgetWriteToken = () => writer.client.removeTokens();

let client: Client | null = null;
let viewer: Promise<string> | null = null;

export function gh(): Client {
  if (!client) client = createClient({ token: getAccessToken().token, userAgent: "glancecard-raycast" });
  return client;
}

/** The login of whoever signed in: "mine" is decided against it, never against a setting. */
export function viewerLogin(): Promise<string> {
  if (!viewer) {
    viewer = gh()
      .graphql<{ viewer: { login: string } }>("query { viewer { login } }")
      .then((d) => d.viewer.login)
      .catch((error) => {
        viewer = null;
        throw error;
      });
  }
  return viewer;
}

export const sameLogin = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();

/** A REST read that answers null on a 404, the way "is it there?" questions want it. */
export async function restOrNull<T>(path: string): Promise<T | null> {
  try {
    return (await gh().rest<T>(path)).data;
  } catch (error) {
    if (error instanceof Error && /HTTP 404\b/.test(error.message)) return null;
    throw error;
  }
}

/** The time zone the calendar and the rhythm are read in: the preference, or this Mac's. */
export function timeZone(): string {
  const mac = Intl.DateTimeFormat().resolvedOptions().timeZone;
  const zone = preferences.timeZone?.trim();
  if (!zone) return mac;
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: zone });
    return zone;
  } catch {
    // "Rome" is no IANA zone: the Mac's, rather than a command that cannot open.
    return mac;
  }
}

export const LOGIN = /^[A-Za-z0-9](?:[A-Za-z0-9-]{0,38})$/;
export const REPOSITORY = /^[A-Za-z0-9-]+\/[A-Za-z0-9._-]+$/;

/** "https://github.com/owner/name", "owner/name/", " owner/name " → "owner/name", or null. */
export function parseRepository(text: string): string | null {
  const full = text
    .trim()
    .replace(/^https?:\/\/github\.com\//i, "")
    .replace(/\.git$/, "")
    .replace(/\/+$/, "");
  return REPOSITORY.test(full) ? full : null;
}

/** A login a tool was given, or the signed-in user's when none; an error that says what to give otherwise. */
export async function loginOrViewer(given: unknown, own: string): Promise<string> {
  const typed = String(given ?? "").trim();
  if (!typed) return viewerLogin();
  const login = parseLogin(typed);
  if (!login)
    throw new Error(`"${typed}" is not a GitHub login: give a login such as "octocat", or nothing for your ${own}`);
  return login;
}

/** "@login", "https://github.com/login" → "login", or null. */
export function parseLogin(text: string): string | null {
  const login = text
    .trim()
    .replace(/^https?:\/\/github\.com\//i, "")
    .replace(/^@/, "")
    .replace(/\/+$/, "");
  return LOGIN.test(login) ? login : null;
}
