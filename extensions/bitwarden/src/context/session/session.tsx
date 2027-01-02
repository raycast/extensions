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
import { InvalidSessionTokenError, NotLoggedInError, VaultIsLockedError } from "~/utils/errors";
import useOnceEffect from "~/utils/hooks/useOnceEffect";
import { hashMasterPasswordForReprompting } from "~/utils/passwords";
import { platform } from "~/utils/platform";
import { isBiometricUnlockAvailable } from "~/utils/preferences";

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
  const sessionGenerationRef = useRef(0);
  const currentTokenRef = useRef<string | undefined>(undefined);

  useOnceEffect(bootstrapSession, bitwarden);

  async function bootstrapSession() {
    try {
      bitwarden
        .setActionListener("lock", handleLock)
        .setActionListener("unlock", handleUnlock)
        .setActionListener("logout", handleLogout);

      const [token, passwordHash, lastActivityTimeString, lastVaultStatus] = await SessionStorage.getSavedSession();
      if (!token || !passwordHash) throw new LockVaultError();

      currentTokenRef.current = token;
      dispatch({ type: "loadState", token, passwordHash });
      bitwarden.setSessionToken(token);

      if (bitwarden.wasCliUpdated) throw new LogoutVaultError(VAULT_LOCK_MESSAGES.CLI_UPDATED);
      if (lastVaultStatus === "locked") throw new LockVaultError();
      if (lastVaultStatus === "unauthenticated") throw new LogoutVaultError();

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
        pendingActionRef.current = bitwarden.lock({ reason: error.message, immediate: true, skipIfLocked: true });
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
    const generation = ++sessionGenerationRef.current;
    currentTokenRef.current = token;
    const passwordHash = password ? await hashMasterPasswordForReprompting(password) : BIOMETRIC_REPROMPT_HASH;
    if (sessionGenerationRef.current !== generation) return;
    await SessionStorage.saveSession(token, passwordHash);
    if (sessionGenerationRef.current !== generation) return;
    await LocalStorage.removeItem(LOCAL_STORAGE_KEY.VAULT_LOCK_REASON);
    if (sessionGenerationRef.current !== generation) return;
    dispatch({ type: "unlock", token, passwordHash });
  }

  async function handleLock(reason?: string) {
    sessionGenerationRef.current += 1;
    currentTokenRef.current = undefined;
    await cleanupPostLock();
    if (reason) await LocalStorage.setItem(LOCAL_STORAGE_KEY.VAULT_LOCK_REASON, reason);
    dispatch({ type: "lock" });
  }

  async function handleLogout(reason?: string) {
    sessionGenerationRef.current += 1;
    currentTokenRef.current = undefined;
    await cleanupPostLogout();
    if (reason) await LocalStorage.setItem(LOCAL_STORAGE_KEY.VAULT_LOCK_REASON, reason);
    dispatch({ type: "logout" });
  }

  /**
   * Runs a verification unlock. Both unlock methods clear the CLI wrapper's session
   * token before invoking the CLI, so a recoverable failed verification (wrong password,
   * dismissed Touch ID) must restore the live token captured when verification began —
   * otherwise later vault reads run without a session while the UI still shows unlocked.
   * On success, logout, lock, or session replacement, the previous token is neither
   * restored nor allowed to commit a stale unlock.
   */
  function verifyThroughUnlock(
    verify: (options: {
      shouldCommit: () => boolean;
      canCommit: () => Promise<boolean>;
    }) => Promise<{ result?: string; error?: unknown }>
  ): Promise<boolean> {
    return verifySessionThroughUnlock({
      bitwarden,
      getCurrentToken: () => currentTokenRef.current,
      getGeneration: () => sessionGenerationRef.current,
      isPersistedSessionActive,
      verify,
    });
  }

  async function confirmMasterPassword(password: string): Promise<boolean> {
    // An empty submit means "re-verify with Touch ID", mirroring the unlock form's
    // primary action. It works in every session: biometric unlock stores a sentinel
    // instead of a master password hash, so there is nothing to compare an empty
    // password against anyway.
    if (password.length === 0) {
      if (!isBiometricUnlockAvailable()) return false;
      return verifyThroughUnlock((options) => bitwarden.unlockWithBiometrics(options));
    }
    // Biometric unlock stores a sentinel instead of a master password hash — the master
    // password itself never passes through the extension, so there is nothing to compare
    // against. Verify the reprompt attempt by re-running `bw unlock` with the entered
    // password: the CLI accepts it only when it is correct. A successful verification
    // rotates the session key, and the unlock listener adopts the new key plus a real
    // reprompt hash, so later reprompts compare hashes directly.
    if (state.passwordHash === BIOMETRIC_REPROMPT_HASH) {
      return verifyThroughUnlock((options) => bitwarden.unlock(password, options));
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

export async function isPersistedSessionActive(expectedToken: string): Promise<boolean> {
  const [savedToken, , , lastStatus] = await SessionStorage.getSavedSession();
  return savedToken === expectedToken && lastStatus !== "locked" && lastStatus !== "unauthenticated";
}

export async function verifySessionThroughUnlock(params: {
  bitwarden: { setSessionToken: (token: string) => void };
  getCurrentToken: () => string | undefined;
  getGeneration: () => number;
  isPersistedSessionActive?: (expectedToken: string) => Promise<boolean>;
  verify: (options: {
    shouldCommit: () => boolean;
    canCommit: () => Promise<boolean>;
  }) => Promise<{ result?: string; error?: unknown }>;
}): Promise<boolean> {
  const { bitwarden, getCurrentToken, getGeneration, isPersistedSessionActive: checkPersisted, verify } = params;
  const startGeneration = getGeneration();
  const previousToken = getCurrentToken();
  const shouldCommit = () => getGeneration() === startGeneration;
  const canCommit = async () => {
    if (!shouldCommit()) return false;
    if (!previousToken) return false;
    if (checkPersisted && !(await checkPersisted(previousToken))) return false;
    return shouldCommit();
  };
  let verificationError: unknown;
  try {
    const { result, error } = await verify({ shouldCommit, canCommit });
    if (!error) {
      // `handleUnlock` advances the generation and stores the rotated token, so compare
      // against the committed token rather than re-checking `shouldCommit()` (which is
      // now false on the happy path).
      return !!result && getCurrentToken() === result;
    }
    verificationError = error;
  } catch (error) {
    // Verification errors (wrong password, canceled prompt) surface as `false`.
    verificationError = error;
  }
  const sessionInvalidated =
    verificationError instanceof NotLoggedInError ||
    verificationError instanceof InvalidSessionTokenError ||
    verificationError instanceof VaultIsLockedError;
  if (
    previousToken &&
    !sessionInvalidated &&
    shouldCommit() &&
    (!checkPersisted || (await checkPersisted(previousToken))) &&
    shouldCommit()
  ) {
    bitwarden.setSessionToken(previousToken);
  }
  return false;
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
