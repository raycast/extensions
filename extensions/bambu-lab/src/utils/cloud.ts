import { LocalStorage } from "@raycast/api";

// Endpoints and login flow follow ha-bambulab (pybambu/bambu_cloud.py).
export type CloudRegion = "global" | "china";

export interface CloudSession {
  region: CloudRegion;
  username: string;
  token: string;
  /** Shown to tell accounts apart; the username is only a numeric ID. */
  email: string;
}

export interface CloudDevice {
  dev_id: string;
  name: string;
  online: boolean;
  dev_product_name?: string;
}

const SESSIONS_KEY = "cloud-sessions";

function apiHost(region: CloudRegion) {
  return region === "china" ? "https://api.bambulab.cn" : "https://api.bambulab.com";
}

export function mqttHost(region: CloudRegion) {
  return region === "china" ? "cn.mqtt.bambulab.com" : "us.mqtt.bambulab.com";
}

async function request(region: CloudRegion, path: string, { body, token }: { body?: object; token?: string } = {}) {
  const response = await fetch(`${apiHost(region)}${path}`, {
    method: body ? "POST" : "GET",
    headers: {
      "Content-Type": "application/json",
      Accept: "application/json",
      ...(token && { Authorization: `Bearer ${token}` }),
    },
    body: body && JSON.stringify(body),
    signal: AbortSignal.timeout(10_000),
  });
  let data: Record<string, unknown> = {};
  try {
    data = JSON.parse(await response.text());
  } catch {
    // Cloudflare blocks and server errors answer with HTML.
  }
  return { status: response.status, data };
}

/** Returns the `u_<uid>` MQTT username stored in the JWT payload, if the token is a JWT. */
export function usernameFromToken(token: string): string | undefined {
  const payload = token.split(".")[1];
  if (!payload || token.split(".").length !== 3) return undefined;
  try {
    const { username } = JSON.parse(Buffer.from(payload, "base64url").toString());
    return typeof username === "string" ? username : undefined;
  } catch {
    return undefined;
  }
}

async function saveSession(region: CloudRegion, token: string, email: string): Promise<string> {
  let username = usernameFromToken(token);
  if (!username) {
    const { data } = await request(region, "/v1/design-user-service/my/preference", { token });
    if (data.uid !== undefined && data.uid !== null) username = `u_${data.uid}`;
  }
  if (!username) throw new Error("Bambu Cloud did not return the account ID.");
  const sessions = await getCloudSessions();
  sessions[username] = { region, username, token, email };
  await LocalStorage.setItem(SESSIONS_KEY, JSON.stringify(sessions));
  return username;
}

/** Signed-in accounts, keyed by MQTT username. */
export async function getCloudSessions(): Promise<Record<string, CloudSession>> {
  const value = await LocalStorage.getItem<string>(SESSIONS_KEY);
  if (!value) return {};
  try {
    return JSON.parse(value);
  } catch {
    return {};
  }
}

export async function signOutOfCloud(username: string) {
  const sessions = await getCloudSessions();
  delete sessions[username];
  await LocalStorage.setItem(SESSIONS_KEY, JSON.stringify(sessions));
}

// shortcut: email codes only; accounts that sign in with a phone number need the SMS endpoint on bambulab.cn.
async function sendEmailCode(region: CloudRegion, email: string) {
  const { status } = await request(region, "/v1/user-service/user/sendemail/code", {
    body: { email, type: "codeLogin" },
  });
  if (status !== 200) throw new Error(`Bambu Cloud could not send a verification code (HTTP ${status}).`);
}

/**
 * Signs in with a password and returns the account's username. Returns no username when Bambu asks for a verification code,
 * which it emails to the account. Accounts without a password (Google, Apple, Facebook)
 * go straight to the code.
 */
export async function signIn(region: CloudRegion, email: string, password: string): Promise<{ username?: string }> {
  if (!password) {
    await sendEmailCode(region, email);
    return {};
  }

  const { status, data } = await request(region, "/v1/user-service/user/login", {
    body: { account: email, password, apiError: "" },
  });
  if (status === 400) throw new Error(typeof data.error === "string" ? data.error : "Incorrect email or password.");
  if (status !== 200) throw new Error(`Bambu Cloud refused the sign-in (HTTP ${status}).`);

  if (typeof data.accessToken === "string" && data.accessToken) {
    return { username: await saveSession(region, data.accessToken, email) };
  }
  // "tfa" accounts can also sign in with an emailed code, which avoids the website's CSRF flow.
  if (data.loginType === "verifyCode" || data.loginType === "tfa") {
    await sendEmailCode(region, email);
    return {};
  }
  throw new Error("Bambu Cloud answered the sign-in with an unknown login type.");
}

export async function signInWithCode(region: CloudRegion, email: string, code: string): Promise<string> {
  const { status, data } = await request(region, "/v1/user-service/user/login", { body: { account: email, code } });
  if (status === 400 && data.code === 1) {
    await sendEmailCode(region, email);
    throw new Error("The code expired. A new code has been sent to your email.");
  }
  if (status === 400 && data.code === 2) throw new Error("The verification code is incorrect.");
  if (status === 400 && typeof data.error === "string") throw new Error(data.error);
  if (status !== 200 || typeof data.accessToken !== "string") {
    throw new Error(`Bambu Cloud refused the code (HTTP ${status}).`);
  }
  return saveSession(region, data.accessToken, email);
}

export async function listCloudDevices(session: CloudSession): Promise<CloudDevice[]> {
  const { status, data } = await request(session.region, "/v1/iot-service/api/user/bind", { token: session.token });
  if (status === 401 || status === 403) {
    throw new Error("Your Bambu Cloud session has expired. Sign out and sign in again.");
  }
  if (status !== 200 || !Array.isArray(data.devices)) {
    throw new Error(`Bambu Cloud could not list your printers (HTTP ${status}).`);
  }
  return data.devices;
}
