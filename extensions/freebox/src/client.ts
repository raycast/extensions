import { getPreferenceValues, LocalStorage } from "@raycast/api";
import { createClient, type Method, serverOrigin } from "./api";

export function configuredOrigin({ freeboxHost, allowLocalHttp } = getPreferenceValues<Preferences>()) {
  return serverOrigin(freeboxHost, allowLocalHttp);
}

function connect(origin: string, appToken?: string) {
  const storageKey = "pairing:" + origin;
  const client = createClient(origin, async () => appToken || (await LocalStorage.getItem<string>(storageKey)));
  return { origin, appToken, storageKey, ...client };
}

// Validate preferences on each operation, before using any cached session.
let cached: ReturnType<typeof connect> | undefined;
function getClient() {
  const preferences = getPreferenceValues<Preferences>();
  const origin = configuredOrigin(preferences);
  const { appToken } = preferences;
  if (!cached || cached.origin !== origin || cached.appToken !== appToken) cached = connect(origin, appToken);
  return cached;
}

export async function request<T>(path: string, method?: Method, body?: unknown) {
  return getClient().request<T>(path, method, body);
}

export async function pair(deviceName: string) {
  const client = getClient();
  if (client.appToken)
    throw new Error("Videz le champ « Jeton d’application » dans les préférences avant de relancer l’association.");
  const pairing = await client.pair(deviceName);
  return {
    ...pairing,
    storageKey: client.storageKey,
    status: () => {
      if (configuredOrigin() !== client.origin) throw new Error("L’adresse a changé. Relancez l’association.");
      return client.status(pairing.track_id);
    },
  };
}
