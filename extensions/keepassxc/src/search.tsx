import { useEffect, useEffectEvent, useRef, useState } from "react";
import { Detail, getPreferenceValues, List, useNavigation } from "@raycast/api";
import { useLocalStorage } from "@raycast/utils";

import { NoDatabaseView } from "./components/add-database-form";
import { SearchDatabase } from "./components/search-database";
import { UnlockDatabase } from "./components/unlock-database";
import { getKeepassxcCliErrorMessage } from "./keepassxc/cli-errors";
import { launchInactivityTimer, lockIfInactive, recordActivity } from "./lock/inactivity-timer";
import { quickUnlock } from "./lock/quick-unlock";
import {
  cachePasswords,
  type Database,
  DATABASES_KEY,
  deleteLegacyCache,
  deletePassword,
  deletePasswords,
  loadPasswords,
} from "./storage/database-cache";
import { showStorageError } from "./storage/local-storage";

const preferences = getPreferenceValues<Preferences.Search>();

/** The number of minutes of inactivity after which the databases are locked */
const lockAfterInactivity = Number(preferences.lockAfterInactivity);

/**
 * The entry point of the Search command
 *
 * Determines which databases are unlocked (their password is cached, or they have
 * none), and renders the search or the unlock form. With the `lockAfterInactivity`
 * preference, an inactivity timer locks every database once it runs out
 */
export default function Command() {
  const { push, pop } = useNavigation();
  const { value: databases = [], setValue: setDatabases, isLoading } = useLocalStorage<Database[]>(DATABASES_KEY, []);
  // the databases found to have a password since Search opened: each save applies them all
  const passwordPaths = useRef(new Set<string>());
  const [passwords, setPasswords] = useState<Record<string, string>>();
  // whether the databases are locked behind Quick Unlock, their passwords kept
  const [isQuickUnlockPending, setIsQuickUnlockPending] = useState(false);
  const stopInactivityTimer = useRef<() => void>(undefined);

  // the timer doesn't run while Quick Unlock is pending, as its activity would unlock the databases
  const startInactivityTimer = () => {
    if (lockAfterInactivity > 0 && !stopInactivityTimer.current) {
      stopInactivityTimer.current = launchInactivityTimer();
    }
  };

  const loadUnlockedPasswords = async () => {
    startInactivityTimer();
    setPasswords(await loadPasswords());
  };

  // asks Touch ID on the user's demand only: asked as Search opens, its prompt can close Raycast
  const unlockWithQuickUnlock = async () => {
    if (!(await quickUnlock?.())) return false;
    try {
      await recordActivity();
      setIsQuickUnlockPending(false);
      await loadUnlockedPasswords();
    } catch (error) {
      showStorageError(error);
      return false;
    }
    return true;
  };

  // locks the databases if the user was inactive, as Search opens
  const checkInactivity = useEffectEvent(() => {
    deleteLegacyCache();
    lockIfInactive(lockAfterInactivity, preferences.quickUnlock && quickUnlock !== undefined)
      .then((isPending) => {
        setIsQuickUnlockPending(isPending);
        return isPending ? setPasswords({}) : loadUnlockedPasswords();
      })
      .catch(showStorageError);
  });

  useEffect(() => {
    checkInactivity();
    return () => stopInactivityTimer.current?.();
  }, []);

  const unlock = async (newPasswords: Record<string, string>) => {
    if (isQuickUnlockPending) {
      // typing a password gives up Quick Unlock: the other kept passwords mustn't unlock their databases
      await deletePasswords().catch(showStorageError);
      setIsQuickUnlockPending(false);
      startInactivityTimer();
    }
    cachePasswords(newPasswords).catch(showStorageError);
    setPasswords((current) => ({ ...current, ...newPasswords }));
  };

  const lock = (path: string, error: Error) => {
    deletePassword(path).catch(showStorageError);
    setPasswords((current = {}) => Object.fromEntries(Object.entries(current).filter(([key]) => key !== path)));
    // a database without a password that now has one (added in KeePassXC): asks it in the unlock form
    if (getKeepassxcCliErrorMessage(error) === "Invalid Credentials") {
      passwordPaths.current.add(path);
      setDatabases(
        databases.map((database) =>
          passwordPaths.current.has(database.path) ? { ...database, hasPassword: true } : database,
        ),
      );
    }
  };

  const isUnlocked = (database: Database) => !database.hasPassword || database.path in (passwords ?? {});

  // pushes the unlock form of the locked databases, popped once one is unlocked
  const showUnlockForm = () =>
    push(
      <UnlockDatabase
        databases={databases.filter((database) => !isUnlocked(database))}
        onUnlock={(newPasswords) => {
          pop();
          unlock(newPasswords);
        }}
        onQuickUnlock={
          isQuickUnlockPending
            ? async () => {
                if (await unlockWithQuickUnlock()) pop();
              }
            : undefined
        }
        onShowUnlockForm={openUnlockForm}
      />,
    );

  // the toast of the unlock form reopens it after later renders: it must use their state, not the one it was created in
  const showUnlockFormRef = useRef(showUnlockForm);
  useEffect(() => {
    showUnlockFormRef.current = showUnlockForm;
  });
  const openUnlockForm = () => showUnlockFormRef.current();

  if (isLoading || !passwords) {
    return <Detail />;
  }

  const unlockedDatabases = databases.filter(isUnlocked);
  const lockedDatabases = databases.filter((database) => !isUnlocked(database));

  if (databases.length === 0) {
    return (
      <List>
        <NoDatabaseView databases={databases} onSave={(database) => setDatabases([database])} />
      </List>
    );
  } else if (unlockedDatabases.length === 0) {
    return (
      <UnlockDatabase
        databases={lockedDatabases}
        onUnlock={unlock}
        onQuickUnlock={isQuickUnlockPending ? unlockWithQuickUnlock : undefined}
        onShowUnlockForm={openUnlockForm}
      />
    );
  } else {
    return (
      // remounted when a database is unlocked or locked, to load the entries of the unlocked ones
      <SearchDatabase
        key={unlockedDatabases.map(({ path }) => path).join("\n")}
        unlockedDatabases={unlockedDatabases}
        lockedDatabases={lockedDatabases}
        passwords={passwords}
        onShowUnlockForm={openUnlockForm}
        onLock={lock}
      />
    );
  }
}
