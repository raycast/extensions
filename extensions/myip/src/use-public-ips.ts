import { getPreferenceValues, LocalStorage } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { useCallback, useRef, useState } from "react";
import {
  networkFingerprint,
  readPublicAddress,
  validateCustomEndpoint,
  queryFingerprint,
  publicAddressStatus,
  publicLookupFailed,
  createRefreshGate,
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
  force: boolean,
  customIPv4?: string,
  customIPv6?: string,
) {
  const result = await readPublicAddress(family, {
    provider,
    direct,
    fingerprint,
    storage,
    force,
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
  const refreshCounter = useRef(0);
  const gate = useRef(createRefreshGate());
  const load = useCallback(
    (
      family: AddressFamily,
      provider: Provider,
      direct: boolean,
      network: string,
      generation: number,
      ipv4?: string,
      ipv6?: string,
    ) => {
      const scope = JSON.stringify([provider, direct, queryFingerprint(network, provider, { ipv4, ipv6 })]);
      return loadAddress(
        family,
        provider,
        direct,
        network,
        generation,
        gate.current.consume(scope, generation, family),
        ipv4,
        ipv6,
      );
    },
    [],
  );
  const ready = settings.data !== undefined;
  const ipv4 = usePromise(
    load,
    ["ipv4", publicIpProvider, directConnection, network, refresh, custom.ipv4, custom.ipv6],
    {
      execute: ready,
    },
  );
  const ipv6 = usePromise(
    load,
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
    refresh: () => {
      const generation = ++refreshCounter.current;
      gate.current.issue(JSON.stringify([publicIpProvider, directConnection, fingerprint]), generation);
      setRefresh(generation);
    },
    setDirect: async (direct: boolean) => {
      await LocalStorage.setItem(DIRECT_KEY, direct);
      setSelection((value) => ({ ...value, direct }));
    },
  };
}
