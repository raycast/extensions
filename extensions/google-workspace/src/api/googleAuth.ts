import { environment } from "@raycast/api";
import { OAuthService, getAccessToken } from "@raycast/utils";

let email: string | undefined;

const DRIVE_SCOPE = "https://www.googleapis.com/auth/drive.readonly";

export function decodeJWT(token: string): { email?: string; sub?: string } {
  const payload = token.split(".")[1];
  const decoded = Buffer.from(payload, "base64").toString("utf-8");
  return JSON.parse(decoded);
}

export const GOOGLE_CLIENT_ID =
  getAppFlavor() === "internal"
    ? "859594387706-m8618flpnahvmr5j8jjni2sfrbiunurv.apps.googleusercontent.com"
    : "859594387706-uunbhp90efuesm18epbs0pakuft1m1kt.apps.googleusercontent.com";

export const google = OAuthService.google({
  // Google Cloud Project: https://ray.so/ci5QOJb
  clientId: GOOGLE_CLIENT_ID,
  authorizeUrl: "https://accounts.google.com/o/oauth2/v2/auth",
  tokenUrl: "https://oauth2.googleapis.com/token",
  scope: `https://www.googleapis.com/auth/userinfo.email https://www.googleapis.com/auth/userinfo.profile ${DRIVE_SCOPE}`,
  onAuthorize({ idToken }) {
    if (!idToken) return;

    const { email: decodedEmail } = decodeJWT(idToken);
    email = decodedEmail;
  },
});

// Google lets users leave Drive access unchecked on the consent screen. Such a token fails every
// Drive request with "insufficient authentication scopes", so drop it to ask for access again.
export async function authorize() {
  const tokens = await google.client.getTokens();
  if (tokens?.scope && !tokens.scope.split(" ").includes(DRIVE_SCOPE)) {
    await google.client.removeTokens();
  }
  return google.authorize();
}

export function getOAuthToken(): string {
  const { token } = getAccessToken();
  return token;
}

export function getUserEmail(): string {
  if (!email) {
    throw new Error("getUserEmail must be used when authenticated");
  }

  return email;
}

function getAppFlavor() {
  if (environment.supportPath.includes("com.raycast.macos.debug")) {
    return "debug";
  } else if (environment.supportPath.includes("com.raycast.macos.internal")) {
    return "internal";
  } else {
    return "release";
  }
}
