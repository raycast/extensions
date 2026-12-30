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
  publicMenuAddress,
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
async function loadAddress(
  family: AddressFamily,
  provider: Provider,
  fingerprint: string,
  refresh: number,
  force: boolean,
  customIPv4?: string,
  customIPv6?: string,
) {
  const result = await readPublicAddress(family, {
    provider,
    fingerprint,
    storage,
    force,
    custom: { ipv4: customIPv4, ipv6: customIPv6 },
  });
  return { ...result, generation: refresh };
}

export function usePublicIps() {
  const preferences = getPreferenceValues<Preferences>();
  const publicIpProvider = chooseProvider(preferences.publicIpProvider);
  const custom = {
    ipv4: validateCustomEndpoint(preferences.customIPv4Url),
    ipv6: validateCustomEndpoint(preferences.customIPv6Url),
  };
  const network = networkFingerprint();
  const fingerprint = queryFingerprint(network, publicIpProvider, custom);
  const scope = JSON.stringify([publicIpProvider, fingerprint]);
  const [refresh, setRefresh] = useState(0);
  const refreshCounter = useRef(0);
  const refreshScope = useRef<string | undefined>(undefined);
  const gate = useRef(createRefreshGate());
  const load = useCallback(
    (family: AddressFamily, provider: Provider, network: string, generation: number, ipv4?: string, ipv6?: string) => {
      const scope = JSON.stringify([provider, queryFingerprint(network, provider, { ipv4, ipv6 })]);
      return loadAddress(
        family,
        provider,
        network,
        generation,
        gate.current.consume(scope, generation, family),
        ipv4,
        ipv6,
      );
    },
    [],
  );
  const ipv4 = usePromise(load, ["ipv4", publicIpProvider, network, refresh, custom.ipv4, custom.ipv6]);
  const ipv6 = usePromise(load, ["ipv6", publicIpProvider, network, refresh, custom.ipv4, custom.ipv6]);
  const isCurrent = (result: (AddressResult & { generation: number }) | undefined) =>
    result?.provider === publicIpProvider && result.fingerprint === fingerprint && result.generation === refresh;
  const currentIPv4 = isCurrent(ipv4.data) ? ipv4.data : undefined;
  const currentIPv6 = isCurrent(ipv6.data) ? ipv6.data : undefined;
  const ipv4Loading = ipv4.isLoading || (!currentIPv4 && !ipv4.error);
  const ipv6Loading = ipv6.isLoading || (!currentIPv6 && !ipv6.error);
  return {
    manualRefreshId: refresh > 0 && refreshScope.current === scope ? refresh : undefined,
    menuIPv4: publicMenuAddress(ipv4.data, publicIpProvider, fingerprint, refresh, ipv4Loading),
    menuIPv6: publicMenuAddress(ipv6.data, publicIpProvider, fingerprint, refresh, ipv6Loading),
    ipv4Loading,
    ipv6Loading,
    lookupFailed: publicLookupFailed(currentIPv4, currentIPv6),
    ipv4: currentIPv4?.address,
    ipv6: currentIPv6?.address,
    ipv4Status: publicAddressStatus("ipv4", publicIpProvider, custom, currentIPv4),
    ipv6Status: publicAddressStatus("ipv6", publicIpProvider, custom, currentIPv6),
    isLoading: ipv4Loading || ipv6Loading,
    refresh: () => {
      const generation = ++refreshCounter.current;
      refreshScope.current = scope;
      gate.current.issue(scope, generation);
      setRefresh(generation);
    },
  };
}
