import { useCachedPromise, useCachedState } from "@raycast/utils";
import { getIconSets } from "./api";
import type { IconRef } from "./icons";

const maxRecentIcons = 48;

export function useIconSets() {
  const { data: sets = [], ...state } = useCachedPromise(getIconSets, [], {
    failureToastOptions: { title: "Could not load the icon sets" },
  });
  return { sets, ...state };
}

/** The icons copied, pasted or downloaded last, newest first. */
export function useRecentIcons() {
  const [recentIcons, setRecentIcons] = useCachedState<IconRef[]>("icons", [], { cacheNamespace: "recent-icons" });
  return {
    recentIcons,
    rememberIcon: ({ name, slug, set }: IconRef) =>
      setRecentIcons((icons) =>
        [{ name, slug, set }, ...icons.filter((icon) => icon.set !== set || icon.slug !== slug)].slice(
          0,
          maxRecentIcons,
        ),
      ),
  };
}
