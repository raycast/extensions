import { createContext, useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { List } from "@raycast/api";
import { showFailureToast } from "@raycast/utils";
import type { ProfileContextValue, StripeProfile, Environment } from "@src/types";
import {
  saveProfiles,
  saveActiveProfileId,
  generateProfileId,
  initializeProfiles,
  saveActiveEnvironment,
} from "@src/utils/profile-storage";
import { resolveActiveProfileId } from "@src/lib/profiles";
import { StripeGuide } from "@src/components/organisms";

export const ProfileContext = createContext<ProfileContextValue | undefined>(undefined);

interface ProfileProviderProps {
  children: ReactNode;
  skipGuide?: boolean;
}

export const ProfileProvider = ({ children, skipGuide = false }: ProfileProviderProps) => {
  const [profiles, setProfiles] = useState<StripeProfile[]>([]);
  const [activeProfileId, setActiveProfileId] = useState<string | null>(null);
  const [activeEnvironment, setActiveEnvironmentState] = useState<Environment>("live");
  const [isInitialized, setIsInitialized] = useState(false);
  const [initError, setInitError] = useState<string | null>(null);

  // Latest committed values, so mutations never compute from a stale render's closure.
  const profilesRef = useRef<StripeProfile[]>([]);
  const activeProfileIdRef = useRef<string | null>(null);
  // Serialises profile writes so they reach storage in the order they were made.
  const writeQueueRef = useRef<Promise<void>>(Promise.resolve());

  useEffect(() => {
    let cancelled = false;
    initializeProfiles()
      .then((config) => {
        if (cancelled) return;
        profilesRef.current = config.profiles;
        activeProfileIdRef.current = config.activeProfileId;
        setProfiles(config.profiles);
        setActiveProfileId(config.activeProfileId);
        setActiveEnvironmentState(config.activeEnvironment);
        setIsInitialized(true);
      })
      .catch((error: unknown) => {
        if (cancelled) return;
        setInitError(error instanceof Error ? error.message : "Failed to initialize profiles");
        setIsInitialized(true);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const enqueueWrite = useCallback((write: () => Promise<void>): Promise<void> => {
    const next = writeQueueRef.current.then(write);
    // Keep the queue alive after a failed write; the caller still sees the rejection.
    writeQueueRef.current = next.catch(() => undefined);
    return next;
  }, []);

  /** Applies `update` to the latest profiles, updates state and persists the computed list. */
  const commitProfiles = useCallback(
    (update: (previous: StripeProfile[]) => StripeProfile[]): Promise<StripeProfile[]> => {
      const next = update(profilesRef.current);
      profilesRef.current = next;
      setProfiles(next);
      return enqueueWrite(() => saveProfiles(next)).then(() => next);
    },
    [enqueueWrite],
  );

  const commitActiveProfileId = useCallback(
    (profileId: string): Promise<void> => {
      activeProfileIdRef.current = profileId;
      setActiveProfileId(profileId);
      return enqueueWrite(() => saveActiveProfileId(profileId));
    },
    [enqueueWrite],
  );

  const setActiveProfile = useCallback(
    async (profileId: string): Promise<void> => {
      try {
        await commitActiveProfileId(profileId);
      } catch (error) {
        await showFailureToast(error, { title: "Failed to switch account" });
      }
    },
    [commitActiveProfileId],
  );

  const setActiveEnvironment = useCallback(
    async (env: Environment): Promise<void> => {
      setActiveEnvironmentState(env);
      try {
        await enqueueWrite(() => saveActiveEnvironment(env));
      } catch (error) {
        await showFailureToast(error, { title: "Failed to switch environment" });
      }
    },
    [enqueueWrite],
  );

  const addProfile = useCallback(
    async (profileData: Omit<StripeProfile, "id">): Promise<void> => {
      const newProfile: StripeProfile = { ...profileData, id: generateProfileId() };
      const next = await commitProfiles((previous) => [...previous, newProfile]);
      if (next.length === 1 || !activeProfileIdRef.current) {
        await commitActiveProfileId(newProfile.id);
      }
    },
    [commitProfiles, commitActiveProfileId],
  );

  const updateProfile = useCallback(
    async (id: string, updates: Partial<Omit<StripeProfile, "id">>): Promise<void> => {
      await commitProfiles((previous) => previous.map((p) => (p.id === id ? { ...p, ...updates, id } : p)));
    },
    [commitProfiles],
  );

  const deleteProfile = useCallback(
    async (id: string): Promise<void> => {
      if (profilesRef.current.length <= 1) return;
      const next = await commitProfiles((previous) => previous.filter((p) => p.id !== id));
      const nextActiveId = resolveActiveProfileId(next, activeProfileIdRef.current);
      if (nextActiveId && nextActiveId !== activeProfileIdRef.current) {
        await commitActiveProfileId(nextActiveId);
      }
    },
    [commitProfiles, commitActiveProfileId],
  );

  const activeProfile = profiles.find((p) => p.id === activeProfileId) ?? null;

  const shouldShowGuide =
    !skipGuide &&
    isInitialized &&
    !initError &&
    activeProfile?.isDefault &&
    !activeProfile.testApiKey &&
    !activeProfile.liveApiKey;

  if (!isInitialized) {
    return <List isLoading={true} searchBarPlaceholder="Loading profiles..." />;
  }

  if (initError) {
    return (
      <List>
        <List.EmptyView
          title="Failed to Initialize Profiles"
          description={`${initError}\n\nTry restarting the extension or check your configuration.`}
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
    setActiveProfile,
    setActiveEnvironment,
    addProfile,
    updateProfile,
    deleteProfile,
  };

  return <ProfileContext.Provider value={contextValue}>{children}</ProfileContext.Provider>;
};
