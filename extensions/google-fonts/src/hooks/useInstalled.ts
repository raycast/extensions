import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { Family } from "../types/catalog";
import { activeFiles } from "../utils/coretext";
import { homebrewFonts } from "../utils/homebrew";
import { canInstall } from "../utils/install";
import { computeInstallStates, type FontFile, listSystemFonts } from "../utils/installState";
import { type LibraryEntry, readLibrary } from "../utils/library";
import { getLogger } from "../utils/logger";
import { showFailure } from "../utils/toast";

const log = getLogger("Library");

type Snapshot = {
  entries: LibraryEntry[];
  system: FontFile[];
  active: Set<string>;
  /** Files the last successful status check covered. */
  known: Set<string>;
  homebrew: Map<string, string> | undefined;
};

function readHomebrew() {
  try {
    return homebrewFonts();
  } catch (error) {
    log.warn("Couldn't read Homebrew's records; not offering to move any fonts", error);
    return undefined;
  }
}

/**
 * What's installed and whether it's on. The folders are read synchronously (fast); on/off comes from
 * one CoreText query through `osascript`. `refresh` re-reads after any install, toggle, or removal.
 */
export function useInstalled(families: Family[]) {
  const [snapshot, setSnapshot] = useState<Snapshot>();
  const latest = useRef(0);

  const refresh = useCallback(async () => {
    // An older refresh that finishes later must not restore stale state.
    const mine = ++latest.current;
    if (!canInstall) {
      setSnapshot({ entries: [], system: [], active: new Set(), known: new Set(), homebrew: undefined });
      return;
    }
    const entries = readLibrary();
    // osascript runs while the folders and Homebrew's records are read.
    const files = entries.flatMap((e) => e.files);
    const status = activeFiles(files);
    status.catch(() => undefined); // handled below; this only stops an unhandled-rejection warning meanwhile
    const system = listSystemFonts();
    const homebrew = readHomebrew();
    // Status is what this refresh read, or unknown: an older read is never shown as current.
    let active = new Set<string>();
    let known = new Set<string>();
    try {
      active = await status;
      known = new Set(files);
    } catch (error) {
      log.error("Couldn't read which fonts are active", error);
      showFailure("Couldn't read font status", error).catch((e) => log.debug("Toast failed", e));
    }
    if (mine !== latest.current) {
      log.debug("Dropped a stale install-state read", { refresh: mine, latest: latest.current });
      return;
    }
    log.debug("Install state", {
      library: entries.length,
      active: entries.filter((e) => e.files.some((f) => active.has(f))).length,
      systemFontFiles: system.length,
      homebrewFontFiles: homebrew?.size,
    });
    setSnapshot({ entries, system, active, known, homebrew });
  }, []);

  useEffect(() => {
    refresh();
  }, [refresh]);

  const states = useMemo(
    () =>
      snapshot
        ? computeInstallStates(
            families,
            snapshot.entries,
            snapshot.active,
            snapshot.system,
            snapshot.homebrew,
            snapshot.known,
          )
        : new Map(),
    [families, snapshot],
  );
  return { states, isLoading: !snapshot, refresh };
}
