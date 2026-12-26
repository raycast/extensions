import { environment, LaunchType, LocalStorage, showToast, Toast } from "@raycast/api";
import { type KeyValueStore, onDamagedData } from "./versioned";

const DAMAGE_REASON: Record<string, string> = {
  unreadable: "it was damaged",
  unsafe: "it contained unsafe data",
  "newer-version": "a newer FileKit saved it",
  "not-migratable": "it couldn't be upgraded",
  invalid: "it no longer looked right",
};

/** Damage found by a background run, which can't show anything: key → reason, until someone has been told. */
const PENDING_KEY = "damage-notices";

type Notices = Record<string, string>;

const inBackground = () => environment.launchType === LaunchType.Background;

function showNotices(notices: Notices): Promise<unknown> {
  return showToast({
    style: Toast.Style.Failure,
    title: "Some FileKit data couldn't be read",
    message: Object.entries(notices)
      .map(
        ([key, reason]) =>
          `“${key}” started fresh because ${DAMAGE_REASON[reason] ?? DAMAGE_REASON.unreadable}. The original was kept (as ${key}.damaged).`,
      )
      .join(" "),
  });
}

async function readPending(): Promise<Notices> {
  try {
    const value: unknown = JSON.parse((await LocalStorage.getItem<string>(PENDING_KEY)) ?? "{}");
    return Object.fromEntries(
      Object.entries(value ?? {}).filter((e): e is [string, string] => typeof e[1] === "string"),
    );
  } catch {
    return {};
  }
}

// One at a time: a background run reads several stores at once, and each may add a note.
let saving: Promise<void> = Promise.resolve();

onDamagedData((key, reason) => {
  if (!inBackground()) {
    void showNotices({ [key]: reason }).catch(() => undefined);
    return undefined;
  }
  saving = saving
    .then(async () => LocalStorage.setItem(PENDING_KEY, JSON.stringify({ ...(await readPending()), [key]: reason })))
    .catch(() => undefined);
  return saving;
});

let checked = false;

/** The first time a command someone opened reads its data, passes on what background runs found. */
async function passOnNotices(): Promise<void> {
  if (checked || inBackground()) return;
  checked = true;
  const notices = await readPending();
  if (Object.keys(notices).length === 0) return;
  await showNotices(notices);
  await LocalStorage.removeItem(PENDING_KEY);
}

export const raycastStorage: KeyValueStore = {
  getItem: (key) => {
    void passOnNotices().catch(() => undefined);
    return LocalStorage.getItem(key);
  },
  setItem: (key, value) => LocalStorage.setItem(key, value),
  removeItem: (key) => LocalStorage.removeItem(key),
};
