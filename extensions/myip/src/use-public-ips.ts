import { getPreferenceValues, LocalStorage } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { useState } from "react";
import {
  networkFingerprint,
  readPublicAddress,
  validateCustomEndpoint,
  queryFingerprint,
  publicAddressStatus,
  publicLookupFailed,
  type AddressFamily,
  type AddressResult,
  type Provider,
} from "./public-ip";
import { chooseProvider } from "./provider-selection";

const storage = {
  get: (key: string) => LocalStorage.getItem<string>(key),
  set: (key: string, value: string) => LocalStorage.setItem(key, value),
};
const DIRECT_KEY = "public-ip-direct";

async function readSettings() {
  const direct = await LocalStorage.getItem<boolean>(DIRECT_KEY);
  return { direct: typeof direct === "boolean" ? direct : undefined };
}

async function loadAddress(
  family: AddressFamily,
  provider: Provider,
  direct: boolean,
  fingerprint: string,
  refresh: number,
  customIPv4?: string,
  customIPv6?: string,
) {
  const result = await readPublicAddress(family, {
    provider,
    direct,
    fingerprint,
    storage,
    force: refresh > 0,
    custom: { ipv4: customIPv4, ipv6: customIPv6 },
  });
  return { ...result, generation: refresh };
}

export function usePublicIps() {
  const preferences = getPreferenceValues<Preferences>();
  const settings = usePromise(readSettings, []);
  const [selection, setSelection] = useState<{ direct?: boolean }>({});
  const publicIpProvider = chooseProvider(preferences.publicIpProvider);
  const directConnection = selection.direct ?? settings.data?.direct ?? preferences.directConnection ?? false;
  const custom = {
    ipv4: validateCustomEndpoint(preferences.customIPv4Url),
    ipv6: validateCustomEndpoint(preferences.customIPv6Url),
  };
  const network = networkFingerprint();
  const fingerprint = queryFingerprint(network, publicIpProvider, custom);
  const [refresh, setRefresh] = useState(0);
  const ready = settings.data !== undefined;
  const ipv4 = usePromise(
    loadAddress,
    ["ipv4", publicIpProvider, directConnection, network, refresh, custom.ipv4, custom.ipv6],
    {
      execute: ready,
    },
  );
  const ipv6 = usePromise(
    loadAddress,
    ["ipv6", publicIpProvider, directConnection, network, refresh, custom.ipv4, custom.ipv6],
    {
      execute: ready,
    },
  );
  const isCurrent = (result: (AddressResult & { generation: number }) | undefined) =>
    ready &&
    result?.provider === publicIpProvider &&
    result.direct === directConnection &&
    result.fingerprint === fingerprint &&
    result.generation === refresh;
  const currentIPv4 = isCurrent(ipv4.data) ? ipv4.data : undefined;
  const currentIPv6 = isCurrent(ipv6.data) ? ipv6.data : undefined;
  return {
    provider: publicIpProvider,
    lookupFailed: publicLookupFailed(currentIPv4, currentIPv6),
    directConnection,
    ipv4: currentIPv4?.address,
    ipv6: currentIPv6?.address,
    ipv4Status: publicAddressStatus("ipv4", publicIpProvider, custom, currentIPv4),
    ipv6Status: publicAddressStatus("ipv6", publicIpProvider, custom, currentIPv6),
    isLoading:
      settings.isLoading ||
      ipv4.isLoading ||
      ipv6.isLoading ||
      (ready && ((!currentIPv4 && !ipv4.error) || (!currentIPv6 && !ipv6.error))),
    refresh: () => setRefresh((value) => value + 1),
    setDirect: async (direct: boolean) => {
      await LocalStorage.setItem(DIRECT_KEY, direct);
      setSelection((value) => ({ ...value, direct }));
    },
  };
}
