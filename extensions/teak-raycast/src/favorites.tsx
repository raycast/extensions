import { Icon } from "@raycast/api";
import { CardsListCommand } from "./components/CardsListCommand";

export default function FavoritesCommand() {
  return (
    <CardsListCommand
      emptyDescription="Mark cards as favorites in Teak to see them here."
      emptyIcon={Icon.Star}
      emptyTitle="No favorites found"
      removeUnfavoritedFromList
      scope={{ favorited: true }}
      searchBarPlaceholder="Search favorites, or filter with tag:, hue:, after:…"
      sectionTitle="Favorites"
    />
  );
}
