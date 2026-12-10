import { createContext, useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { Action, ActionPanel, Alert, confirmAlert, Icon, List, openExtensionPreferences } from "@raycast/api";
import { showFailureToast } from "@raycast/utils";
import type { ProfileContextValue, StripeProfile, Environment } from "@src/types";
import {
  CorruptProfilesError,
  saveProfiles,
  saveActiveProfileId,
  generateProfileId,
  initializeProfiles,
  resetCorruptProfiles,
  saveActiveEnvironment,
} from "@src/utils/profile-storage";
import { hasAnyApiKey, resolveEnvironmentForProfile } from "@src/lib/profiles";
import {
  addProfileToState,
  deleteProfileFromState,
  updateProfileInState,
  type ProfileState,
} from "@src/lib/profile-mutations";
import { StripeGuide } from "@src/components/organisms";

export const ProfileContext = createContext<ProfileContextValue | undefined>(undefined);

interface ProfileProviderProps {
  children: ReactNode;
  skipGuide?: boolean;
}

type InitError = { message: string; corrupt: boolean };

const EMPTY_STATE: ProfileState = { profiles: [], activeProfileId: null };

export const ProfileProvider = ({ children, skipGuide = false }: ProfileProviderProps) => {
  const [state, setState] = useState<ProfileState>(EMPTY_STATE);
  const [activeEnvironment, setActiveEnvironmentState] = useState<Environment>("live");
  const [isInitialized, setIsInitialized] = useState(false);
  const [initError, setInitError] = useState<InitError | null>(null);
  const [loadCount, setLoadCount] = useState(0);

  // Latest committed state, so mutations never compute from a stale render's closure.
  const stateRef = useRef<ProfileState>(EMPTY_STATE);
  const environmentRef = useRef<Environment>("live");
  // Serialises storage writes so they reach storage in the order they were made.
  const writeQueueRef = useRef<Promise<void>>(Promise.resolve());

  const applyState = useCallback((next: ProfileState) => {
    stateRef.current = next;
    setState(next);
  }, []);

  const applyEnvironment = useCallback((next: Environment) => {
    environmentRef.current = next;
    setActiveEnvironmentState(next);
  }, []);

  useEffect(() => {
    let cancelled = false;
    initializeProfiles()
      .then((config) => {
        if (cancelled) return;
        applyState({ profiles: config.profiles, activeProfileId: config.activeProfileId });
        applyEnvironment(config.activeEnvironment);
        setInitError(null);
        setIsInitialized(true);
      })
      .catch((error: unknown) => {
        if (cancelled) return;
        setInitError({
          message: error instanceof Error ? error.message : "Failed to initialize profiles",
          corrupt: error instanceof CorruptProfilesError,
        });
        setIsInitialized(true);
      });
    return () => {
      cancelled = true;
    };
  }, [applyState, applyEnvironment, loadCount]);

  const enqueueWrite = useCallback((write: () => Promise<void>): Promise<void> => {
    const next = writeQueueRef.current.then(write);
    // Keep the queue alive after a failed write; the caller still sees the rejection.
    writeQueueRef.current = next.catch(() => undefined);
    return next;
  }, []);

  /**
   * Computes the next profiles and active id from the latest state, applies both at once, then persists what
   * changed. When the active profile changes, the environment follows it in the same step (see
   * {@link resolveEnvironmentForProfile}), so no render pairs the new profile with an environment it has no key for.
   * If a write fails, the previous state is restored (unless a later change already replaced it) and the returned
   * promise rejects. Returning `null` from `compute` means "no change".
   */
  const commit = useCallback(
    (compute: (previous: ProfileState) => ProfileState | null): Promise<void> => {
      const previous = stateRef.current;
      const next = compute(previous);
      if (!next) return Promise.resolve();

      const profilesChanged = next.profiles !== previous.profiles;
      const activeChanged = next.activeProfileId !== previous.activeProfileId;
      const previousEnvironment = environmentRef.current;
      const nextEnvironment = activeChanged
        ? resolveEnvironmentForProfile(
            next.profiles.find((p) => p.id === next.activeProfileId),
            previousEnvironment,
          )
        : previousEnvironment;
      const environmentChanged = nextEnvironment !== previousEnvironment;

      applyState(next);
      if (environmentChanged) applyEnvironment(nextEnvironment);
      return enqueueWrite(async () => {
        if (profilesChanged) await saveProfiles(next.profiles);
        if (activeChanged && next.activeProfileId) await saveActiveProfileId(next.activeProfileId);
        if (environmentChanged) await saveActiveEnvironment(nextEnvironment);
      }).catch((error: unknown) => {
        if (stateRef.current === next) {
          applyState(previous);
          if (environmentChanged && environmentRef.current === nextEnvironment) applyEnvironment(previousEnvironment);
        }
        throw error;
      });
    },
    [applyState, applyEnvironment, enqueueWrite],
  );

  const setActiveProfile = useCallback(
    async (profileId: string): Promise<void> => {
      try {
        await commit((previous) =>
          previous.activeProfileId === profileId || !previous.profiles.some((p) => p.id === profileId)
            ? null
            : { ...previous, activeProfileId: profileId },
        );
      } catch (error) {
        await showFailureToast(error, { title: "Failed to switch account" });
      }
    },
    [commit],
  );

  const setActiveEnvironment = useCallback(
    async (env: Environment): Promise<void> => {
      applyEnvironment(env);
      try {
        await enqueueWrite(() => saveActiveEnvironment(env));
      } catch (error) {
        await showFailureToast(error, { title: "Failed to switch environment" });
      }
    },
    [applyEnvironment, enqueueWrite],
  );

  const addProfile = useCallback(
    (profileData: Omit<StripeProfile, "id">): Promise<void> =>
      commit((previous) => addProfileToState(previous, { ...profileData, id: generateProfileId() })),
    [commit],
  );

  const updateProfile = useCallback(
    (id: string, updates: Partial<Omit<StripeProfile, "id">>): Promise<void> =>
      commit((previous) => updateProfileInState(previous, id, updates)),
    [commit],
  );

  const deleteProfile = useCallback(
    (id: string): Promise<void> => commit((previous) => deleteProfileFromState(previous, id)),
    [commit],
  );

  const resetProfiles = useCallback(async () => {
    const confirmed = await confirmAlert({
      title: "Reset Saved Accounts?",
      message:
        "The unreadable saved accounts are kept in a backup in the extension's storage, and the extension starts again from the API keys in its Preferences.",
      primaryAction: { title: "Reset", style: Alert.ActionStyle.Destructive },
    });
    if (!confirmed) return;
    try {
      await resetCorruptProfiles();
      setIsInitialized(false);
      setLoadCount((count) => count + 1);
    } catch (error) {
      await showFailureToast(error, { title: "Failed to reset accounts" });
    }
  }, []);

  const { profiles, activeProfileId } = state;
  const activeProfile = profiles.find((p) => p.id === activeProfileId) ?? null;

  // Only a first run with no key anywhere gets the guide; with a key on any profile the commands show their own
  // missing-key state and the profile switcher instead.
  const shouldShowGuide = !skipGuide && isInitialized && !initError && !profiles.some(hasAnyApiKey);

  if (!isInitialized) {
    return <List isLoading={true} searchBarPlaceholder="Loading profiles..." />;
  }

  if (initError) {
    return (
      <List>
        <List.EmptyView
          icon={Icon.ExclamationMark}
          title="Failed to Initialize Profiles"
          description={
            initError.corrupt
              ? `${initError.message}\n\nReset them to start again from the keys in the extension Preferences.`
              : `${initError.message}\n\nTry restarting the extension or check your configuration.`
          }
          actions={
            <ActionPanel>
              {initError.corrupt && (
                <Action
                  title="Reset Saved Accounts"
                  icon={Icon.ArrowCounterClockwise}
                  style={Action.Style.Destructive}
                  onAction={resetProfiles}
                />
              )}
              <Action title="Open Extension Preferences" icon={Icon.Gear} onAction={openExtensionPreferences} />
            </ActionPanel>
          }
        />
      </List>
    );
  }

  if (shouldShowGuide) {
    return <StripeGuide />;
  }

  const contextValue: ProfileContextValue = {
    activeProfile,
    activeEnvironment,
    profiles,
    isReadOnly: activeProfile?.readOnly === true,
    setActiveProfile,
    setActiveEnvironment,
    addProfile,
    updateProfile,
    deleteProfile,
  };

  return <ProfileContext.Provider value={contextValue}>{children}</ProfileContext.Provider>;
};
