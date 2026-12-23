import { getPreferenceValues, LocalStorage } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { useState } from "react";
import {
  networkFingerprint,
  readPublicAddress,
  validateCustomEndpoint,
  queryFingerprint,
  publicAddressStatus,
  type AddressFamily,
  type AddressResult,
  type Provider,
} from "./public-ip";
import { chooseProvider, getSystemRegion, resolveProvider, type ProviderChoice } from "./provider-selection";

const storage = {
  get: (key: string) => LocalStorage.getItem<string>(key),
  set: (key: string, value: string) => LocalStorage.setItem(key, value),
};
const PROVIDER_KEY = "public-ip-provider";
const DIRECT_KEY = "public-ip-direct";

async function readSettings() {
  const [provider, direct, region] = await Promise.all([
    LocalStorage.getItem<string>(PROVIDER_KEY),
    LocalStorage.getItem<boolean>(DIRECT_KEY),
    getSystemRegion(),
  ]);
  return {
    provider,
    region,
    direct: typeof direct === "boolean" ? direct : undefined,
  };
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
  const preferences = getPreferenceValues<{
    publicIpProvider: ProviderChoice;
    directConnection: boolean;
    customIPv4Url?: string;
    customIPv6Url?: string;
  }>();
  const settings = usePromise(readSettings, []);
  const [selection, setSelection] = useState<{ provider?: ProviderChoice; direct?: boolean }>({});
  const providerChoice = chooseProvider(selection.provider ?? settings.data?.provider, preferences.publicIpProvider);
  const region = settings.data?.region;
  const publicIpProvider = resolveProvider(providerChoice, region);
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
    providerChoice,
    customConfigured: Boolean(custom.ipv4 || custom.ipv6),
    region,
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
    selectProvider: async (provider: ProviderChoice) => {
      await LocalStorage.setItem(PROVIDER_KEY, provider);
      setSelection((value) => ({ ...value, provider }));
    },
    setDirect: async (direct: boolean) => {
      await LocalStorage.setItem(DIRECT_KEY, direct);
      setSelection((value) => ({ ...value, direct }));
    },
  };
}
