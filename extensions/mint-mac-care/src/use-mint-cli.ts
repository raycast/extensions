import { Cache } from "@raycast/api";
import { useCallback, useEffect, useState } from "react";
import "./command-name";
import { mintAppStamp, onMintBlocked, stillBlocked } from "./mint-blocker";
import type { HeldBlocker, MintAppBlocker } from "./mint-blocker";
import { keepableResolution, keptResolution, resolveMintCLI, resolveMintCLIAsync } from "./mint-cli";
import type { KeptResolution, MintCLIResolution } from "./mint-cli";

// The last ready check, shared by every command: one small JSON value.
const cache = new Cache({ namespace: "mint-cli", capacity: 64 * 1024 });
const KEY = "resolution";
/** A request Mint refused (`mint-blocker.ts`), kept for every command while Applications is unchanged. */
const BLOCKER_KEY = "blocker";

/** One object per blocker, so a check that finds the same one again draws nothing new. */
const BLOCKED: Record<MintAppBlocker, MintCLIResolution> = {
  "other-edition": { status: "other-edition" },
  untrusted: { status: "untrusted" },
  "not-found": { status: "not-found" },
};

function readKept(): KeptResolution | undefined {
  try {
    return (JSON.parse(cache.get(KEY) ?? "null") as KeptResolution | null) ?? undefined;
  } catch {
    return undefined;
  }
}

function keep(resolution: MintCLIResolution): void {
  const kept = keepableResolution(resolution);
  if (kept) cache.set(KEY, JSON.stringify(kept));
  else cache.remove(KEY);
}

/** The kept blocker while the apps in Applications are the ones Mint refused; a changed app clears it. */
function heldBlocker(): MintCLIResolution | undefined {
  let held: HeldBlocker | undefined;
  try {
    held = (JSON.parse(cache.get(BLOCKER_KEY) ?? "null") as HeldBlocker | null) ?? undefined;
  } catch {
    held = undefined;
  }
  if (!held) return undefined;
  const status = stillBlocked(held);
  if (!status) cache.remove(BLOCKER_KEY);
  return status ? BLOCKED[status] : undefined;
}

/** The full check (codesign of mint-cli and `mint-cli version`), kept for the next opening when it is ready. */
function resolveAndKeep(): MintCLIResolution {
  const resolution = resolveMintCLI();
  keep(resolution);
  return resolution;
}

/** A request Mint refused (`mint-blocker.ts`): every command opens on it until the app in Applications changes. */
export function keepBlocker(blocker: MintAppBlocker): void {
  cache.set(BLOCKER_KEY, JSON.stringify({ status: blocker, stamp: mintAppStamp() } satisfies HeldBlocker));
}

/**
 * Mint's CLI for a command with no view (Get Back Space, round 13), by the hook's rules: the kept blocker, else the
 * last ready check while the same mint-cli is first in line, else the full check, kept for the next command.
 */
export async function mintCLIForRun(): Promise<MintCLIResolution> {
  const held = heldBlocker();
  if (held) return held;
  const fromKept = keptResolution(readKept());
  if (fromKept) return fromKept;
  const checked = await resolveMintCLIAsync();
  keep(checked);
  return checked;
}

/**
 * Mint's CLI for a command. The first frame comes from the last ready check when the same mint-cli file is still
 * first in line (no codesign, no process: the command draws at once); the full check then runs right after that frame
 * and replaces it only when its answer differs. With nothing kept, the full check runs first, as before.
 *
 * A request Mint refused (another edition in Applications, a copy that is not intact, no Mint) turns the command into
 * that blocker's page at once, and every command opens on it until the app in Applications changes.
 */
export function useMintCLI(): { resolution: MintCLIResolution; recheck: () => MintCLIResolution } {
  const [held] = useState(() => heldBlocker());
  const [fromKept] = useState(() => (held ? undefined : keptResolution(readKept())));
  const [resolution, setResolution] = useState<MintCLIResolution>(() => held ?? fromKept ?? resolveAndKeep());
  useEffect(
    () =>
      onMintBlocked((blocker) => {
        keepBlocker(blocker);
        setResolution(BLOCKED[blocker]);
      }),
    [],
  );
  useEffect(() => {
    if (!fromKept) return;
    // The full check, off Raycast's thread, once the first frame is up; it replaces that frame only when it differs.
    let current = true;
    void resolveMintCLIAsync().then((checked) => {
      keep(checked);
      const same =
        checked.status === "ready" &&
        checked.path === fromKept.path &&
        checked.version.appVersion === fromKept.version.appVersion;
      // A refusal that came in meanwhile stands: the CLI being fine does not make Mint take requests.
      if (current && !same && !heldBlocker()) setResolution(checked);
    });
    return () => {
      current = false;
    };
  }, [fromKept]);
  const recheck = useCallback(() => {
    // While the refused app is still there, checking mint-cli again would only find it ready and ask Mint again.
    const blocked = heldBlocker();
    if (blocked) {
      setResolution(blocked);
      return blocked;
    }
    const nextResolution = resolveAndKeep();
    setResolution(nextResolution);
    return nextResolution;
  }, []);
  return { resolution, recheck };
}
