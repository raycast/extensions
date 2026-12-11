// auth.ts
import axios from "axios";
import {
  dexcomApplicationId,
  usDexcomAuthenticateURL,
  usDexcomLoginURL,
  dexcomAuthenticateURL,
  dexcomLoginURL,
} from "../constants";
import { LocalStorage } from "@raycast/api";
import { showFailureToast } from "@raycast/utils";

// Sessions are saved per account and region, so changing either in settings never reads another account's data.
export function sessionKey(accountName: string, isNorthAmerica: boolean) {
  return `sessionId:${isNorthAmerica ? "us" : "ous"}:${accountName}`;
}

export async function forgetSession(
  accountName: string,
  isNorthAmerica: boolean,
) {
  await LocalStorage.removeItem(sessionKey(accountName, isNorthAmerica));
  // Sessions saved before they were kept per account.
  await LocalStorage.removeItem("sessionId");
}

// Signs in to Dexcom Share and saves the session. Throws if Dexcom turns the sign-in away.
export async function signInToShare(
  accountName: string,
  password: string,
  isNorthAmerica: boolean,
): Promise<string> {
  const authResponse = await axios.post(
    isNorthAmerica ? usDexcomAuthenticateURL : dexcomAuthenticateURL,
    {
      accountName,
      password,
      applicationId: dexcomApplicationId,
    },
  );

  const accountId = authResponse.data;

  const loginResponse = await axios.post(
    isNorthAmerica ? usDexcomLoginURL : dexcomLoginURL,
    {
      accountId,
      password,
      applicationId: dexcomApplicationId,
    },
  );

  const sessionId = loginResponse.data;
  // Dexcom can answer without a session, or with an all-zero one, when it turns the sign-in away.
  if (typeof sessionId !== "string" || !sessionId || /^[0-]+$/.test(sessionId))
    throw new Error("Dexcom didn't return a session");
  await LocalStorage.setItem(
    sessionKey(accountName, isNorthAmerica),
    sessionId,
  );
  return sessionId;
}

// Like signInToShare, but shows a failure toast and returns undefined instead of throwing.
export async function authenticateWithDexcom(
  accountName: string,
  password: string,
  isNorthAmerica: boolean,
): Promise<string | undefined> {
  try {
    return await signInToShare(accountName, password, isNorthAmerica);
  } catch (error) {
    await showFailureToast({
      title: "Authentication Failed",
      message: String(error),
    });
    return undefined;
  }
}
