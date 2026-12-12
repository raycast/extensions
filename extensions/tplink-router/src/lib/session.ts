import { Cache, getPreferenceValues } from "@raycast/api";
import { RouterClient, RouterError, type SessionSnapshot } from "./client";
import { md5Hex } from "./crypto";

const cache = new Cache({ namespace: "router-session" });
const SESSION_KEY = "session";

export function routerAddress(): string {
  return new RouterClient(getPreferenceValues<Preferences>().host || "192.168.0.1", "", "").host;
}

function newClient() {
  const preferences = getPreferenceValues<Preferences>();
  const client = new RouterClient(
    preferences.host || "192.168.0.1",
    preferences.username?.trim() || "admin",
    preferences.password,
  );
  // Tie the saved session to the address and login, so changing the preferences starts over.
  const fingerprint = md5Hex(`${client.host}\n${preferences.username ?? ""}\n${preferences.password}`);
  return { client, fingerprint };
}

function loadSession(fingerprint: string): SessionSnapshot | undefined {
  try {
    const saved = JSON.parse(cache.get(SESSION_KEY) ?? "null") as (SessionSnapshot & { fingerprint: string }) | null;
    return saved?.fingerprint === fingerprint ? saved : undefined;
  } catch {
    return undefined;
  }
}

function saveSession(client: RouterClient, fingerprint: string) {
  const snapshot = client.snapshot();
  if (snapshot) cache.set(SESSION_KEY, JSON.stringify({ ...snapshot, fingerprint }));
}

/** Drops the saved login, e.g. after a reboot ends the router's sessions. */
export function forgetSession() {
  cache.remove(SESSION_KEY);
}

let queue: Promise<unknown> = Promise.resolve();

/**
 * Runs work with a logged-in client. The login is kept between calls and commands, because logging in
 * costs three extra round trips; when the router has dropped the session, it logs in again and retries once.
 * Calls are queued because the router allows only one admin session at a time.
 * `takeOver: false` (the menu bar) never signs out someone using the web interface in a browser.
 */
export function withRouter<T>(
  work: (client: RouterClient) => Promise<T>,
  { takeOver = true }: { takeOver?: boolean } = {},
): Promise<T> {
  const run = async () => {
    const { client, fingerprint } = newClient();
    const saved = loadSession(fingerprint);
    if (saved) {
      client.restore(saved);
      try {
        return await work(client);
      } catch (error) {
        if (!(error instanceof RouterError && error.sessionExpired)) throw error;
        forgetSession();
      }
    }
    const fresh = newClient().client;
    await fresh.login({ takeOver });
    saveSession(fresh, fingerprint);
    return work(fresh);
  };
  const result = queue.then(run, run);
  queue = result.catch(() => undefined);
  return result;
}
