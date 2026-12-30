import { Action, Icon, showToast, Toast } from "@raycast/api";
import { favoriteId, type Favorite } from "./favorite-model";
import { saveFavorite } from "./favorite-store";

export function FavoriteAction({
  item,
  saved,
  label,
  shortcut = true,
}: {
  item: Favorite;
  saved?: Favorite;
  label?: string;
  shortcut?: boolean;
}) {
  const target = label ?? (item.entry && !item.server ? "Route" : "");
  const title = saved
    ? target
      ? "Remove " + target + " from Favorites"
      : "Remove from Favorites"
    : target
      ? "Add " + target + " to Favorites"
      : "Add to Favorites";
  return (
    <Action
      title={title}
      icon={saved ? Icon.StarDisabled : Icon.Star}
      shortcut={shortcut ? { modifiers: ["cmd", "shift"], key: "f" } : undefined}
      onAction={async () => {
        if (await saveFavorite(item, saved ? "remove" : "add"))
          await showToast({
            style: Toast.Style.Success,
            title: saved ? "Removed from Favorites" : "Added to Favorites",
            message: saved?.isDefault ? "Default cleared." : undefined,
          });
      }}
    />
  );
}

export function favoriteMap(items: Favorite[] | undefined | null) {
  return new Map(items?.map((item) => [favoriteId(item), item]));
}
