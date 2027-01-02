import { Action, ActionPanel, Color, Icon, Keyboard, List } from "@raycast/api";
import { ComponentActions } from "./components/ComponentActions";
import { EmptyState } from "./components/EmptyState";
import { ShortlistSection } from "./components/ShortlistActions";
import { ShortlistView } from "./components/ShortlistView";
import { useFavourites, useMotif } from "./lib/cli";
import { LIST_AGENT_PICKS, pickMarkdown, pickedItem, statusTag, titleOf } from "./lib/shortlists";
import { Shortlist, cardFromItem } from "./lib/types";

export default function AgentPicks() {
  const { data, isLoading, error, revalidate } = useMotif<Shortlist[]>(LIST_AGENT_PICKS);
  const favourites = useFavourites();
  const picks = error ? [] : (data ?? []);

  return (
    <List isLoading={isLoading} isShowingDetail={picks.length > 0} searchBarPlaceholder="Filter by component or task">
      {!isLoading && picks.length === 0 && (
        <EmptyState
          as={List.EmptyView}
          error={error}
          onRetry={revalidate}
          icon={Icon.Stars}
          title="No Agent Picks Yet"
          description="When your coding agent chooses a component by itself, its choice and the alternatives appear here."
        />
      )}
      {picks.map((pick) => (
        <Row key={pick.id} pick={pick} favourites={favourites} onChange={revalidate} />
      ))}
    </List>
  );
}

const FAVOURITE = { icon: { source: Icon.Star, tintColor: Color.Yellow }, tooltip: "Favorite" };

function Row({
  pick,
  favourites,
  onChange,
}: {
  pick: Shortlist;
  favourites: ReturnType<typeof useFavourites>;
  onChange: () => void;
}) {
  const choice = pickedItem(pick);
  const isFavourite = choice ? favourites.has(choice.componentId) : false;
  const changedByYou = pick.decidedBy === "user";
  const review = (
    <Action.Push
      title="Review Alternatives"
      icon={Icon.AppWindowGrid3x3}
      shortcut={Keyboard.Shortcut.Common.Edit}
      target={
        <ShortlistView id={pick.id} loaded={pick} onChange={onChange} onFavouritesChange={favourites.revalidate} />
      }
    />
  );
  const shortlistSection = <ShortlistSection shortlist={pick} onRefresh={onChange} onRemoved={onChange} />;

  return (
    <List.Item
      icon={changedByYou ? Icon.Person : Icon.Stars}
      title={choice?.name ?? titleOf(pick)}
      keywords={[String(pick.id), pick.task ?? "", pick.agent ?? "", ...pick.items.map((item) => item.name)]}
      accessories={[
        ...(isFavourite ? [FAVOURITE] : []),
        ...(changedByYou ? [{ tag: statusTag(pick) }] : []),
        { date: new Date(pick.createdAt), tooltip: "Chosen" },
      ]}
      detail={<List.Item.Detail markdown={pickMarkdown(pick)} />}
      actions={
        choice ? (
          <ComponentActions
            card={cardFromItem(choice, isFavourite)}
            onFavouriteChange={(favourite) => favourites.set(choice.componentId, favourite)}
            onChange={favourites.revalidate}
          >
            <ActionPanel.Section>{review}</ActionPanel.Section>
            {shortlistSection}
          </ComponentActions>
        ) : (
          <ActionPanel title={titleOf(pick)}>
            {review}
            {shortlistSection}
          </ActionPanel>
        )
      }
    />
  );
}
