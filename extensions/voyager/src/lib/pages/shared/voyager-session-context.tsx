import { closeMainWindow, showToast, Toast } from "@raycast/api";
import { createContext, useContext, useMemo, type ReactNode } from "react";
import { useBridgeDeps, useVoyagerAddress } from "$lib/use-voyager";
import { openLink, type VoyagerAddress } from "$lib/voyager/address";
import { callBridge, decideOpen, type BridgeDeps, type OpenDecision } from "$lib/voyager/bridge";
import { needsReveal } from "$lib/voyager/browse";
import { openAppLink } from "$lib/voyager/launcher";
import { parseOpenResult, type EntryKind } from "$lib/voyager/protocol";

type VoyagerSession = {
  address: VoyagerAddress;
  deps: BridgeDeps;
  /** Opens a path via an app link. Files and packages open selected in their parent folder. */
  openPath: (path: string, kind: EntryKind) => Promise<void>;
  /**
   * Opens a pinned tab through an app request and reports opened, target-missing, and open-failed here.
   * Connection, setup, and update failures render differently per screen, so only the result is returned.
   */
  openPinned: (targetToken: string) => Promise<OpenDecision>;
};

const VoyagerSessionContext = createContext<VoyagerSession | undefined>(undefined);

export async function showOpenFailed() {
  await showToast({
    style: Toast.Style.Failure,
    title: "Couldn't Open in Voyager",
    message: "Try again from Voyager.",
  });
}

export async function showTargetMissing() {
  await showToast({ style: Toast.Style.Failure, title: "This Item Is No Longer in Voyager" });
}

/** Shares one command's connection target and open actions with pushed lists. */
export function VoyagerSessionProvider({ children }: { children: ReactNode }) {
  const address = useVoyagerAddress();
  const deps = useBridgeDeps(address);
  const session = useMemo<VoyagerSession>(
    () => ({
      address,
      deps,
      openPath: async (path, kind) => {
        if (await openAppLink(address, openLink(address, path, needsReveal(kind)))) {
          await closeMainWindow();
        } else {
          await showOpenFailed();
        }
      },
      openPinned: async (targetToken) => {
        const decision = decideOpen(
          await callBridge("work_item.open", { target_token: targetToken }, parseOpenResult, deps),
        );
        switch (decision.kind) {
          case "opened":
            await closeMainWindow();
            break;
          case "target_missing":
            await showTargetMissing();
            break;
          case "stale_target":
            await showToast({ style: Toast.Style.Failure, title: "Choose the Pinned Tab Again" });
            break;
          case "timed_out":
            await showToast({ style: Toast.Style.Failure, title: "Voyager Took Too Long to Open This Tab" });
            break;
          case "open_failed":
          case "failed":
            await showOpenFailed();
            break;
        }
        return decision;
      },
    }),
    [address, deps],
  );
  return <VoyagerSessionContext.Provider value={session}>{children}</VoyagerSessionContext.Provider>;
}

export function useVoyagerSession(): VoyagerSession {
  const session = useContext(VoyagerSessionContext);
  if (!session) throw new Error("VoyagerSessionProvider is missing");
  return session;
}
