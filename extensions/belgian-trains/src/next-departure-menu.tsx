import { environment, Icon, launchCommand, LaunchType, MenuBarExtra, open } from "@raycast/api";
import { useEffect, useState } from "react";
import { describeError } from "./lib/errors";
import { readFavorites, routeKey } from "./lib/favorites";
import { formatDay, formatDelay, formatTime, isSameDay, plannerUrl } from "./lib/format";
import { expectedTime, nextDeparture } from "./lib/journey";
import { MenuState, REFRESH_MS, shouldFetch } from "./lib/menu";
import { api, cache, favoritesStore, language } from "./lib/raycast";
import type { FavoriteRoute } from "./lib/types";

const CACHE_KEY = "menu-state";

function cachedState(): MenuState | undefined {
  try {
    return JSON.parse(cache.get(CACHE_KEY) ?? "null") ?? undefined;
  } catch {
    return undefined;
  }
}

async function refresh(route: FavoriteRoute): Promise<MenuState> {
  const key = `${routeKey(route)}-${language()}`;
  const previous = cachedState();
  const now = Date.now();
  const userInitiated = environment.launchType === LaunchType.UserInitiated;
  if (previous && !shouldFetch(previous, key, now, userInitiated)) return previous;
  let next: MenuState;
  try {
    const connections = await api.connections(route.from.id, route.to.id, language());
    next = { key, connections, fetchedAt: now, attemptedAt: now };
  } catch (error) {
    const same = previous?.key === key ? previous : undefined;
    next = {
      key,
      connections: same?.connections ?? [],
      fetchedAt: same?.fetchedAt ?? 0,
      attemptedAt: now,
      error: describeError(error).title,
    };
  }
  cache.set(CACHE_KEY, JSON.stringify(next));
  return next;
}

export default function Command() {
  const [result, setResult] = useState<{ route?: FavoriteRoute; state?: MenuState; problem?: string }>();

  useEffect(() => {
    (async () => {
      try {
        const [route] = await readFavorites(favoritesStore);
        setResult(route ? { route, state: await refresh(route) } : {});
      } catch (error) {
        setResult({ problem: describeError(error).title });
      }
    })();
  }, []);

  if (!result) return <MenuBarExtra icon={Icon.Train} isLoading />;

  const { route, state, problem } = result;
  const now = Date.now();
  const next = state && nextDeparture(state.connections, now / 1000);
  const outdated = !!state && now - state.fetchedAt > 2 * REFRESH_MS;

  let title: string | undefined;
  if (next) {
    const expected = expectedTime(next.departure);
    const delay = formatDelay(next.departure.delay)?.replace(" min", "");
    const day = isSameDay(expected, now / 1000) ? "" : `${formatDay(next.departure.time).split(" ")[0]} `;
    title = `${day}${formatTime(next.departure.time)}${delay ? ` ${delay}` : ""}${outdated ? " ?" : ""}`;
  } else if (route) {
    title = "—";
  }

  return (
    <MenuBarExtra icon={Icon.Train} title={title} tooltip="Belgian Trains">
      {route ? (
        <MenuBarExtra.Section title={`${route.from.name} → ${route.to.name}`}>
          {next ? (
            <MenuBarExtra.Item
              title={`Departs ${formatTime(expectedTime(next.departure))}, platform ${next.departure.platform}${next.departure.platformChanged ? " (changed)" : ""}`}
              subtitle={formatDelay(next.departure.delay)}
              onAction={() => launchCommand({ name: "favorite-routes", type: LaunchType.UserInitiated })}
            />
          ) : (
            <MenuBarExtra.Item title="No upcoming departure found" />
          )}
          {!!state?.fetchedAt && <MenuBarExtra.Item title={`Updated ${formatTime(state.fetchedAt / 1000)}`} />}
          {state?.error && <MenuBarExtra.Item title={`Refresh failed: ${state.error}`} />}
        </MenuBarExtra.Section>
      ) : (
        <MenuBarExtra.Item title={problem ?? "No favorite route saved yet"} />
      )}
      <MenuBarExtra.Section>
        <MenuBarExtra.Item
          title="Show Favorite Routes"
          onAction={() => launchCommand({ name: "favorite-routes", type: LaunchType.UserInitiated })}
        />
        <MenuBarExtra.Item title="Open SNCB Planner" onAction={() => open(plannerUrl(language()))} />
      </MenuBarExtra.Section>
    </MenuBarExtra>
  );
}
