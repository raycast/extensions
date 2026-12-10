import { useMemo } from "react";
import { useProfileContext } from "@src/hooks/use-profile-context";
import { getKeyFingerprint } from "@src/lib/key-fingerprint";
import type { Environment } from "@src/types";

export type StripeScope = {
  profileId: string;
  environment: Environment;
  /** Hash of the API key in use; changes when the key changes even if the profile id does not. */
  keyFingerprint: string;
};

/**
 * Identity of the data source the current view reads from. Include it in every cache key (`useCachedPromise`
 * args) and compare it after `await` to discard responses that belong to a previous account or environment.
 */
export const useStripeScope = (): StripeScope => {
  const { activeProfile, activeEnvironment } = useProfileContext();
  const apiKey = activeEnvironment === "test" ? activeProfile?.testApiKey : activeProfile?.liveApiKey;
  const profileId = activeProfile?.id ?? "none";
  const keyFingerprint = getKeyFingerprint(apiKey);
  return useMemo(
    () => ({ profileId, environment: activeEnvironment, keyFingerprint }),
    [profileId, activeEnvironment, keyFingerprint],
  );
};

/** True when two scopes point at the same account, environment and key. */
export const isSameScope = (a: StripeScope, b: StripeScope): boolean =>
  a.profileId === b.profileId && a.environment === b.environment && a.keyFingerprint === b.keyFingerprint;
