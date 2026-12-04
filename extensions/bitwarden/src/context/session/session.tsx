import { LocalStorage, getPreferenceValues } from "@raycast/api";
import { createContext, PropsWithChildren, ReactNode, useContext, useMemo, useRef } from "react";
import UnlockForm from "~/components/UnlockForm";
import { VaultLoadingFallback } from "~/components/searchVault/VaultLoadingFallback";
import { BIOMETRIC_REPROMPT_HASH, LOCAL_STORAGE_KEY, VAULT_LOCK_MESSAGES } from "~/constants/general";
import { VAULT_TIMEOUT } from "~/constants/preferences";
import { useBitwarden } from "~/context/bitwarden";
import { useSessionReducer } from "~/context/session/reducer";
import {
  checkSystemLockedSinceLastAccess,
  checkSystemSleptSinceLastAccess,
  SessionStorage,
} from "~/context/session/utils";
import { SessionState } from "~/types/session";
import { Cache } from "~/utils/cache";
import { captureException } from "~/utils/development";
import useOnceEffect from "~/utils/hooks/useOnceEffect";
import { hashMasterPasswordForReprompting } from "~/utils/passwords";
import { platform } from "~/utils/platform";

export type Session = {
  active: boolean;
  confirmMasterPassword: (password: string) => Promise<boolean>;
} & Pick<SessionState, "token" | "isLoading" | "isLocked" | "isAuthenticated">;

export const SessionContext = createContext<Session | null>(null);

export type SessionProviderProps = PropsWithChildren<{
  loadingFallback?: ReactNode;
  unlock?: boolean;
}>;

/**
 * Component which provides a session via the {@link useSession} hook.
 * @param props.unlock If true, an unlock form will be displayed if the vault is locked or unauthenticated.
 */
export function SessionProvider(props: SessionProviderProps) {
  const { children, loadingFallback = <VaultLoadingFallback />, unlock } = props;

  const bitwarden = useBitwarden();
  const [state, dispatch] = useSessionReducer();
  const pendingActionRef = useRef<Promise<any>>(Promise.resolve());

  useOnceEffect(bootstrapSession, bitwarden);

  async function bootstrapSession() {
    try {
      bitwarden
        .setActionListener("lock", handleLock)
        .setActionListener("unlock", handleUnlock)
        .setActionListener("logout", handleLogout);

      const [token, passwordHash, lastActivityTimeString, lastVaultStatus] = await SessionStorage.getSavedSession();
      if (!token || !passwordHash) throw new LockVaultError();

      dispatch({ type: "loadState", token, passwordHash });
      bitwarden.setSessionToken(token);

      if (bitwarden.wasCliUpdated) throw new LogoutVaultError(VAULT_LOCK_MESSAGES.CLI_UPDATED);
      if (lastVaultStatus === "locked") throw new LockVaultError();
      if (lastVaultStatus === "unauthenticated") throw new LogoutVaultError();

      // One-use continuation for the biometric unlock flow: it summons the hidden window
      // by restarting the command, and the restart must not immediately re-lock a vault
      // that was just unlocked (e.g. with the "Immediately" vault timeout).
      const freshUnlockAt = Number((await LocalStorage.getItem(LOCAL_STORAGE_KEY.BIOMETRIC_FRESH_UNLOCK)) ?? 0);
      await LocalStorage.removeItem(LOCAL_STORAGE_KEY.BIOMETRIC_FRESH_UNLOCK);
      if (freshUnlockAt && Date.now() - freshUnlockAt < BIOMETRIC_FRESH_UNLOCK_GRACE_MS) {
        dispatch({ type: "finishLoadingSavedState" });
        return;
      }

      if (lastActivityTimeString) {
        const lastActivityTime = new Date(lastActivityTimeString);

        const vaultTimeoutMs = +getPreferenceValues<Preferences>().repromptIgnoreDuration;
        if (platform === "macos" && vaultTimeoutMs === VAULT_TIMEOUT.SYSTEM_LOCK) {
          if (await checkSystemLockedSinceLastAccess(lastActivityTime)) {
            throw new LockVaultError(VAULT_LOCK_MESSAGES.SYSTEM_LOCK);
          }
        } else if (platform === "macos" && vaultTimeoutMs === VAULT_TIMEOUT.SYSTEM_SLEEP) {
          if (await checkSystemSleptSinceLastAccess(lastActivityTime)) {
            throw new LockVaultError(VAULT_LOCK_MESSAGES.SYSTEM_SLEEP);
          }
        } else if (vaultTimeoutMs !== VAULT_TIMEOUT.NEVER) {
          const timeElapseSinceLastActivity = Date.now() - lastActivityTime.getTime();
          if (vaultTimeoutMs === VAULT_TIMEOUT.IMMEDIATELY || timeElapseSinceLastActivity >= vaultTimeoutMs) {
            throw new LockVaultError(VAULT_LOCK_MESSAGES.TIMEOUT);
          }
        }
      }

      dispatch({ type: "finishLoadingSavedState" });
    } catch (error) {
      if (error instanceof LockVaultError) {
        pendingActionRef.current = bitwarden.lock({ reason: error.message, immediate: true, checkVaultStatus: true });
      } else if (error instanceof LogoutVaultError) {
        pendingActionRef.current = bitwarden.logout({ reason: error.message, immediate: true });
      } else {
        pendingActionRef.current = bitwarden.lock({ immediate: true });
        dispatch({ type: "failLoadingSavedState" });
        captureException("Failed to bootstrap session state", error);
      }
    }
  }

  async function handleUnlock(password: string | null, token: string) {
    const passwordHash = password ? await hashMasterPasswordForReprompting(password) : BIOMETRIC_REPROMPT_HASH;
    await SessionStorage.saveSession(token, passwordHash);
    await LocalStorage.removeItem(LOCAL_STORAGE_KEY.VAULT_LOCK_REASON);
    dispatch({ type: "unlock", token, passwordHash });
  }

  async function handleLock(reason?: string) {
    await cleanupPostLock();
    if (reason) await LocalStorage.setItem(LOCAL_STORAGE_KEY.VAULT_LOCK_REASON, reason);
    dispatch({ type: "lock" });
  }

  async function handleLogout(reason?: string) {
    await cleanupPostLogout();
    if (reason) await LocalStorage.setItem(LOCAL_STORAGE_KEY.VAULT_LOCK_REASON, reason);
    dispatch({ type: "logout" });
  }

  /** Whether the biometric unlock feature is enabled and supported on this platform. */
  function isBiometricUnlockAvailable(): boolean {
    const { biometricUnlock } = getPreferenceValues<AllPreferences>();
    return !!biometricUnlock && platform === "macos";
  }

  /**
   * Runs a verification unlock. Both unlock methods clear the CLI wrapper's session
   * token before invoking the CLI, so a failed verification (wrong password, dismissed
   * Touch ID) must restore the previous token — otherwise later vault reads run without
   * a session while the UI still shows the vault unlocked. On success the unlock
   * listener has already adopted the rotated key, so there is nothing to restore.
   */
  async function verifyThroughUnlock(verify: () => Promise<{ error?: unknown }>): Promise<boolean> {
    const previousToken = state.token;
    try {
      const { error } = await verify();
      if (!error) return true;
    } catch {
      // Verification errors (wrong password, canceled prompt) surface as `false`.
    }
    if (previousToken) bitwarden.setSessionToken(previousToken);
    return false;
  }

  async function confirmMasterPassword(password: string): Promise<boolean> {
    // An empty submit means "re-verify with Touch ID", mirroring the unlock form's
    // primary action. It works in every session: biometric unlock stores a sentinel
    // instead of a master password hash, so there is nothing to compare an empty
    // password against anyway.
    if (password.length === 0) {
      if (!isBiometricUnlockAvailable()) return false;
      return verifyThroughUnlock(() => bitwarden.unlockWithBiometrics());
    }
    // Biometric unlock stores a sentinel instead of a master password hash — the master
    // password itself never passes through the extension, so there is nothing to compare
    // against. Verify the reprompt attempt by re-running `bw unlock` with the entered
    // password: the CLI accepts it only when it is correct. A successful verification
    // rotates the session key, and the unlock listener adopts the new key plus a real
    // reprompt hash, so later reprompts compare hashes directly.
    if (state.passwordHash === BIOMETRIC_REPROMPT_HASH) {
      return verifyThroughUnlock(() => bitwarden.unlock(password));
    }
    const enteredPasswordHash = await hashMasterPasswordForReprompting(password);
    return enteredPasswordHash === state.passwordHash;
  }

  const contextValue: Session = useMemo(
    () => ({
      token: state.token,
      isLoading: state.isLoading,
      isAuthenticated: state.isAuthenticated,
      isLocked: state.isLocked,
      active: !state.isLoading && state.isAuthenticated && !state.isLocked,
      confirmMasterPassword,
    }),
    [state, confirmMasterPassword]
  );

  if (state.isLoading) return loadingFallback;

  const showUnlockForm = state.isLocked || !state.isAuthenticated;
  const _children = state.token ? children : null;

  return (
    <SessionContext.Provider value={contextValue}>
      {showUnlockForm && unlock ? <UnlockForm pendingAction={pendingActionRef.current} /> : _children}
    </SessionContext.Provider>
  );
}

export async function cleanupPostLock() {
  await SessionStorage.clearSession();
}

export async function cleanupPostLogout() {
  await SessionStorage.logoutClearSession();
  Cache.clear();
}

export function useSession(): Session {
  const session = useContext(SessionContext);
  if (session == null) {
    throw new Error("useSession must be used within a SessionProvider");
  }

  return session;
}

class LockVaultError extends Error {
  constructor(lockReason?: string) {
    super(lockReason);
  }
}

class LogoutVaultError extends Error {
  constructor(lockReason?: string) {
    super(lockReason);
  }
}

/** How long a biometric unlock is considered "just completed" by a relaunched command */
const BIOMETRIC_FRESH_UNLOCK_GRACE_MS = 10_000;
