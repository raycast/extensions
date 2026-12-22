import { failToast, onErrorToast } from "@chrismessina/raycast-kit";
import { useEffect } from "react";
import { Action, Icon, showToast, Toast } from "@raycast/api";
import { useCachedPromise } from "@raycast/utils";
import { DATA_VERSION } from "../lib/api";
import { addFavorite, fetchFavorites, removeFavorite, type Favorite, type FavoriteKind } from "../lib/favorites";

const loadFavorites = async (dataVersion: string) => ({ dataVersion, ...(await fetchFavorites()) });

// useCachedPromise doesn't re-render one component when another updates the same cached data, so a list would keep its
// star after the action removed it. A change therefore refreshes every mounted copy; fetchFavorites shares one read.
const refreshers = new Set<() => void>();

export function useFavorites() {
  const favorites = useCachedPromise(loadFavorites, [DATA_VERSION], {
    onError: onErrorToast({ title: "Couldn't load favorites" }),
  });
  const { revalidate } = favorites;
  useEffect(() => {
    refreshers.add(revalidate);
    return () => void refreshers.delete(revalidate);
  }, [revalidate]);
  return favorites;
}

export function FavoriteAction({
  kind,
  id,
  name,
  shortcut = true,
}: {
  kind: FavoriteKind;
  id: string;
  name: string;
  /** Pass false where this is the first or second action: Raycast gives those their own shortcuts. */
  shortcut?: boolean;
}) {
  const { data } = useFavorites();
  const existing: Favorite | undefined = data?.[kind].find((f) => f.id === id);

  async function toggle() {
    const toast = await showToast({
      style: Toast.Style.Animated,
      title: existing ? `Removing ${name} from Favorites…` : `Adding ${name} to Favorites…`,
    });
    try {
      await (existing ? removeFavorite(existing) : addFavorite(kind, id));
      // Wait for the new list, so the toast doesn't report a change the star doesn't show yet.
      const updated = fetchFavorites();
      refreshers.forEach((refresh) => refresh());
      const refreshed = await updated.then(
        () => true,
        () => false,
      );
      toast.style = Toast.Style.Success;
      toast.title = existing ? `Removed ${name}` : `Favorited ${name}`;
      if (!refreshed) toast.message = "Couldn’t refresh your favorites, so the star may be out of date.";
    } catch (error) {
      failToast(toast, error, {
        title: existing ? "Couldn't remove favorite" : "Couldn't add favorite",
      });
    }
  }

  return (
    <Action
      title={existing ? "Remove from Favorites" : "Add to Favorites"}
      icon={existing ? Icon.StarDisabled : Icon.Star}
      shortcut={
        shortcut
          ? {
              macOS: { modifiers: ["cmd", "shift"], key: "f" },
              Windows: { modifiers: ["ctrl", "shift"], key: "f" },
            }
          : undefined
      }
      onAction={toggle}
    />
  );
}
