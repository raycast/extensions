import { environment } from "@raycast/api";
import * as fs from "node:fs";
import * as path from "node:path";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { homeDirectory, defaultDeps } from "./voyager/bridge.ts";
import type { BridgeDeps, BridgeOutcome } from "./voyager/bridge.ts";
import { resolveAddress, resolveChannel } from "./voyager/address.ts";
import { getExtensionPreferences } from "./preferences.ts";
import type { VoyagerAddress } from "./voyager/address.ts";

// Development builds read this file in the extension support folder to connect to an internal Voyager build.
const CHANNEL_OVERRIDE_FILE = "voyager-channel";

function readChannelOverride(): string | undefined {
  try {
    return fs.readFileSync(path.join(environment.supportPath, CHANNEL_OVERRIDE_FILE), "utf8");
  } catch {
    return undefined;
  }
}

export function useVoyagerAddress(): VoyagerAddress {
  const channel = useMemo(
    () => resolveChannel(environment.isDevelopment, environment.isDevelopment ? readChannelOverride() : undefined),
    [],
  );
  return useMemo(() => resolveAddress(channel, homeDirectory()), [channel]);
}

export function useBridgeDeps(address: VoyagerAddress): BridgeDeps {
  return useMemo(() => defaultDeps(address, { showHidden: getExtensionPreferences().showHidden }), [address]);
}

export type BridgeQuery<T> = {
  outcome: BridgeOutcome<T> | undefined;
  isLoading: boolean;
  /** When keepOnFailure is true, a failed reload keeps the current result. */
  reload: (keepOnFailure?: boolean) => void;
  setOutcome: (outcome: BridgeOutcome<T>) => void;
};

/** Query fetched once on mount and again on reload. Stale responses are discarded. */
export function useBridgeQuery<T>(load: () => Promise<BridgeOutcome<T>>): BridgeQuery<T> {
  const [outcome, setOutcome] = useState<BridgeOutcome<T> | undefined>(undefined);
  const [isLoading, setIsLoading] = useState(true);
  const generation = useRef(0);
  const loadRef = useRef(load);
  loadRef.current = load;
  const current = useRef<BridgeOutcome<T> | undefined>(undefined);
  current.current = outcome;

  const run = useCallback((keepOnFailure: boolean) => {
    const mine = ++generation.current;
    setIsLoading(true);
    loadRef
      .current()
      .then((next) => {
        if (mine !== generation.current) return;
        const previous = current.current;
        const failed = next.kind !== "ok" && next.kind !== "empty";
        setOutcome(keepOnFailure && failed && previous?.kind === "ok" ? previous : next);
      })
      .finally(() => {
        if (mine === generation.current) setIsLoading(false);
      });
  }, []);

  useEffect(() => {
    run(false);
    return () => {
      generation.current += 1;
    };
  }, [run]);

  const reload = useCallback((keepOnFailure = false) => run(keepOnFailure), [run]);
  const replace = useCallback((next: BridgeOutcome<T>) => {
    generation.current += 1;
    setOutcome(next);
    setIsLoading(false);
  }, []);

  return { outcome, isLoading, reload, setOutcome: replace };
}
