import { useCallback, useEffect, useRef, useState } from "react";
import { getPreferenceValues, Toast } from "@raycast/api";
import type { Catalog, Family } from "../types/catalog";
import { fetchCatalog } from "../utils/catalog/fetch";
import { diffCatalogs, isStale, readCatalog, writeCatalog } from "../utils/catalog/store";
import { errorText, nameSome, plural } from "../utils/format";
import { getLogger } from "../utils/logger";
import { prunePreviews } from "../utils/preview";
import { failure, showFailure, showOwnedToast, startToast } from "../utils/toast";

type Mode = "initial" | "background" | "manual";

const log = getLogger("Catalog");

/** One fetch at a time per command process. The dev renderer's mount replay joins it instead of refetching. */
let inflight: Promise<Catalog> | undefined;

/** One empty list, so `families` keeps its identity while there is no catalog. */
const NO_FAMILIES: Family[] = [];

async function fetchAndStore(previous: Catalog | undefined): Promise<Catalog> {
  const { apiKey } = getPreferenceValues<Preferences>();
  const next = await fetchCatalog({ apiKey: apiKey || undefined, previous });
  writeCatalog(next);
  return next;
}

/**
 * The catalog, cached in supportPath and refreshed in place, so new Google Fonts families appear
 * without a new extension build.
 *
 * Surfaces, one per case:
 * - no cache, fetch fails → the caller shows `error`: the empty view, or a toast when Manage has rows to list
 * - cache shown, background refresh fails → failure toast, cache stays on screen
 * - manual refresh → progress toast, then what changed
 *
 * Hand-written rather than `useCachedPromise`: the cache is a file that both commands share, and it is written whole
 * or not at all; it refreshes by itself only once that file is a day old; and a manual refresh can take over a
 * background one that is already running, which changes what the user is told when it ends.
 */
export function useCatalog() {
  const [catalog, setCatalog] = useState<Catalog | undefined>(() => readCatalog());
  const [isLoading, setIsLoading] = useState(!catalog);
  const [error, setError] = useState<string>();
  const catalogRef = useRef(catalog);
  const modeRef = useRef<Mode>("background");

  const refresh = useCallback(async (mode: Mode) => {
    // A manual request while a background refresh runs upgrades it, so the user still gets feedback.
    if (mode === "manual" || !inflight) modeRef.current = mode;
    const previous = catalogRef.current;
    // A retry replaces the error view with the loading state; the error comes back only if this attempt fails.
    if (!previous) setError(undefined);
    const toast =
      mode === "background"
        ? undefined
        : await startToast({
            style: Toast.Style.Animated,
            title: previous ? "Refreshing catalog…" : "Loading Google Fonts…",
          });

    const owner = !inflight;
    setIsLoading(true);
    inflight ??= fetchAndStore(previous);
    try {
      const next = await inflight;
      catalogRef.current = next;
      setCatalog(next);
      setError(undefined);
      if (!owner && !toast) return;

      const { added, removed } = previous ? diffCatalogs(previous, next) : { added: [], removed: [] };
      const changes = [
        added.length ? `New: ${nameSome(added)}` : "",
        removed.length ? `Retired: ${nameSome(removed)}` : "",
      ]
        .filter(Boolean)
        .join(" · ");

      if (modeRef.current === "background") {
        if (changes) {
          await showOwnedToast({ style: Toast.Style.Success, title: "Google Fonts catalog updated", message: changes });
        }
      } else if (toast) {
        await toast.finish({
          style: Toast.Style.Success,
          title: !previous
            ? `Loaded ${plural(next.families.length, "family", "families")}`
            : changes
              ? "Catalog updated"
              : "Catalog is up to date",
          message: changes || (previous ? plural(next.families.length, "family", "families") : undefined),
        });
      }
    } catch (err) {
      const message = errorText(err);
      log.error(`Catalog ${mode} refresh failed`, err);
      if (!previous) {
        // The empty view is the error surface, so our progress toast goes away rather than turning red.
        setError(message);
        toast?.dismiss();
        return;
      }
      const title = "Couldn't refresh the catalog";
      const detail = `Showing the copy from ${new Date(previous.fetchedAt).toLocaleDateString("en-US")}. ${message}`;
      if (toast) await toast.finish({ ...failure(title, err), message: detail });
      else if (modeRef.current === "background") await showFailure(title, err, detail);
    } finally {
      if (owner) inflight = undefined;
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    const cached = catalogRef.current;
    // Previews from an older catalog are deleted only once this one has been on disk for a day, so no
    // view opened from the older catalog (Choose Styles, say) can still be showing them.
    if (cached && isStale(cached)) prunePreviews(cached.families);
    if (!cached) refresh("initial");
    else if (isStale(cached)) refresh("background");
  }, [refresh]);

  const families = catalog?.families ?? NO_FAMILIES;
  return { catalog, families, isLoading, error, refresh: () => refresh("manual"), retry: () => refresh("initial") };
}
