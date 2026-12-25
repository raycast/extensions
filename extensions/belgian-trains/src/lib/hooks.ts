import { showToast, Toast } from "@raycast/api";
import { showFailureToast, usePromise } from "@raycast/utils";
import { useCallback, useEffect, useRef, useState } from "react";
import { describeError } from "./errors";
import { addRoute, insertRoute, moveRoute, readFavorites, removeRoute, routeKey, updateFavorites } from "./favorites";
import { api, cache, favoritesStore, homeStationInput, language } from "./raycast";
import { loadStations, resolveStation } from "./stations";
import type { FavoriteRoute, Station } from "./types";

class RequestError extends Error {
  constructor(
    readonly key: string,
    readonly reason: unknown,
  ) {
    super("Could not load train data", { cause: reason });
  }
}

/** Keep earlier results for the same query only, including after a failed refresh. */
export function useRequest<T>(key: string, load: () => Promise<T>) {
  const previous = useRef<{ key: string; value: T }>(undefined);
  const request = usePromise(
    async (requestKey: string) => {
      try {
        return { key: requestKey, value: await load() };
      } catch (error) {
        throw new RequestError(requestKey, error);
      }
    },
    [key],
    {
      onData: (result) => {
        previous.current = result;
      },
      onError: async (error) => {
        if (error instanceof RequestError && previous.current?.key === error.key) {
          const { title, description } = describeError(error.reason);
          await showFailureToast(error.reason, { title: `${title}: showing earlier results`, message: description });
        }
      },
    },
  );

  const failure = request.error instanceof RequestError && request.error.key === key ? request.error : undefined;
  const current = request.data?.key === key ? request.data : undefined;
  const saved = previous.current?.key === key ? previous.current : undefined;
  return {
    data: (current ?? saved)?.value,
    error: !request.isLoading ? failure?.reason : undefined,
    isLoading: request.isLoading || (!current && !failure),
    reload: request.revalidate,
  };
}

export function useStations() {
  const lang = language();
  return useRequest(`stations-${lang}`, async () => {
    const list = await loadStations(lang, cache, api.stations);
    const stations = [...list.stations].sort((a, b) => a.name.localeCompare(b.name, lang));
    return { ...list, stations };
  });
}

// Screens pushed on top of each other each hold the routes; all of them re-read after a change.
const favoriteListeners = new Set<() => void>();

export function useFavorites() {
  const [routes, setRoutes] = useState<FavoriteRoute[]>();
  const [error, setError] = useState<unknown>();

  const reload = useCallback(
    () =>
      readFavorites(favoritesStore).then(setRoutes, (reason) => {
        setRoutes([]);
        setError(reason);
      }),
    [],
  );

  useEffect(() => {
    reload();
    favoriteListeners.add(reload);
    return () => void favoriteListeners.delete(reload);
  }, [reload]);

  /** Returns false when nothing could be saved. `toast` is read after the change was applied. */
  async function change(
    apply: (current: FavoriteRoute[]) => FavoriteRoute[],
    toast: () => Omit<Toast.Options, "style">,
  ): Promise<boolean> {
    try {
      setRoutes(await updateFavorites(favoritesStore, apply));
      favoriteListeners.forEach((listener) => listener());
      await showToast({ style: Toast.Style.Success, ...toast() });
      return true;
    } catch (reason) {
      await showFailureToast(reason, { title: "Could Not Save Favorites" });
      return false;
    }
  }

  /** Returns true only when the route was not saved before. */
  async function add(route: FavoriteRoute): Promise<boolean> {
    let added = false;
    const saved = await change(
      (current) => {
        const next = addRoute(current, route);
        added = next !== current;
        return next;
      },
      () => ({ title: added ? "Saved to Favorite Routes" : "Already in Favorite Routes" }),
    );
    return saved && added;
  }

  async function remove(route: FavoriteRoute) {
    let index = -1;
    let removed = route;
    await change(
      (current) => {
        index = current.findIndex((r) => routeKey(r) === routeKey(route));
        removed = current[index] ?? route;
        return removeRoute(current, route);
      },
      () => ({
        title: "Removed from Favorite Routes",
        primaryAction:
          index < 0
            ? undefined
            : {
                title: "Undo",
                onAction: () =>
                  void change(
                    (current) => insertRoute(current, removed, index),
                    () => ({ title: "Route Restored" }),
                  ),
              },
      }),
    );
  }

  return {
    routes,
    error,
    add,
    remove,
    move: (route: FavoriteRoute, offset: -1 | 1) =>
      change(
        (current) => moveRoute(current, route, offset),
        () => ({ title: "Favorite Routes Reordered" }),
      ),
  };
}

/** The home station and every station of a favorite route, shown first in pickers. */
export function splitStations(stations: Station[], routes: FavoriteRoute[]) {
  const input = homeStationInput();
  const resolution = input ? resolveStation(input, stations) : undefined;
  const home = resolution && "station" in resolution ? resolution.station : undefined;
  const problem = resolution && "problem" in resolution ? resolution.problem : undefined;
  const ids = new Set([...(home ? [home.id] : []), ...routes.flatMap((r) => [r.from.id, r.to.id])]);
  const favorites = [...ids].flatMap((id) => stations.filter((s) => s.id === id));
  return {
    home,
    homeWarning: problem && `The home station "${input}" is ${problem}. Check the extension preferences.`,
    favorites,
    others: stations.filter((s) => !ids.has(s.id)),
  };
}
