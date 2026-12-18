import { useEffect, useRef, useState } from "react";
import { AccountCount, loadCounts, RefreshMode } from "../counts";
import { Account, Credentials } from "../platforms/platform";

const refreshInterval = 30 * 60 * 1_000;

enum LoadStatus {
  Loading,
  Ready,
}

type WidgetCounts = {
  status: LoadStatus;
  readings: ReadonlyMap<string, AccountCount>;
};

export function useWidgetCounts(accounts: Account[], credentials: Credentials) {
  const [data, setData] = useState<WidgetCounts>({ status: LoadStatus.Ready, readings: new Map() });
  const refresh = useRef<(() => Promise<void>) | undefined>(undefined);

  useEffect(() => {
    if (accounts.length === 0) {
      setData((previous) => ({ ...previous, status: LoadStatus.Ready }));
      return;
    }

    let mounted = true;
    let pending: Promise<void> | undefined;

    function update(mode: RefreshMode) {
      if (pending) {
        return pending;
      }

      setData((previous) => ({ ...previous, status: LoadStatus.Loading }));
      pending = loadCounts(accounts, credentials, mode)
        .then((readings) => {
          if (mounted) {
            setData({ status: LoadStatus.Ready, readings });
          }
        })
        .finally(() => {
          pending = undefined;
        });
      return pending;
    }

    refresh.current = () => update(RefreshMode.Manual);
    void update(RefreshMode.Automatic);
    const timer = setInterval(() => void update(RefreshMode.Automatic), refreshInterval);

    return () => {
      mounted = false;
      refresh.current = undefined;
      clearInterval(timer);
    };
  }, [accounts, credentials]);

  return {
    readings: data.readings,
    isLoading:
      accounts.length > 0 &&
      (data.status === LoadStatus.Loading || accounts.some(({ key }) => !data.readings.has(key))),
    refresh: async () => refresh.current?.(),
  };
}
