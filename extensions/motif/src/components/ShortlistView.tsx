import { Action, ActionPanel, Color, Grid, Icon, LaunchType, launchCommand, useNavigation } from "@raycast/api";
import { showFailureToast } from "@raycast/utils";
import { useState } from "react";
import { MotifError, motif, useCategories, useFavourites, useMotif } from "../lib/cli";
import { frameworkName, mixesFrameworks } from "../lib/frameworks";
import { dyeFor } from "../lib/pattern";
import { authorOf, statusTag, titleOf } from "../lib/shortlists";
import { licenceAccessory, tile } from "../lib/tile";
import { withToast } from "../lib/toast";
import { Shortlist, cardFromItem, sourceIdOf } from "../lib/types";
import { ComponentActions } from "./ComponentActions";
import { EmptyState } from "./EmptyState";
import { PickAction, PickWithNoteAction, RejectAction, ShortlistSection } from "./ShortlistActions";

interface Props {
  id: number;
  /** The shortlist, when the view that opens this one has it already. */
  loaded?: Shortlist;
  /** True when rendered directly as a command's root view (omits navigationTitle). */
  isRoot?: boolean;
  onChange?: () => void;
  onFavouritesChange?: () => void;
}

/** A shortlist's options side by side. The selected one plays, and its reason is spelled out above the tiles. */
export function ShortlistView({ id, loaded, isRoot = false, onChange, onFavouritesChange }: Props) {
  const { pop } = useNavigation();
  const [selected, setSelected] = useState<string | null>(null);
  // A decision or a refresh replaces what the view opened with. The hook may hold an older answer from its cache.
  const [latest, setLatest] = useState(loaded);
  const show = ["shortlist", "show", String(id)];
  const fetched = useMotif<Shortlist>(show, { execute: !loaded });
  const favourites = useFavourites();
  const shortlist = latest ?? (fetched.error ? undefined : fetched.data);

  // Only the pattern needs a dye, so libraries are read only when an option has no picture.
  const needsPattern = shortlist?.items.some((item) => item.available && !item.poster) ?? false;
  const libraries = useCategories({ execute: needsPattern }).data?.sources;

  const onDecided = (next: Shortlist) => {
    setLatest(next);
    onChange?.();
  };
  const refresh = () =>
    withToast("Refreshing", "Could not refresh", async () => {
      setLatest(await motif<Shortlist>(show));
    });

  if (!shortlist) {
    const unknown = fetched.error instanceof MotifError && fetched.error.code === "NOT_FOUND";
    return (
      <Grid isLoading={fetched.isLoading} navigationTitle={isRoot ? undefined : `Shortlist #${id}`}>
        {!fetched.isLoading && (
          <EmptyState
            as={Grid.EmptyView}
            error={unknown ? undefined : fetched.error}
            onRetry={fetched.revalidate}
            title={`No Shortlist #${id}`}
            description="It may have been deleted. Press Enter to see the ones you have."
          >
            <Action
              title="Show All Shortlists"
              icon={Icon.List}
              onAction={async () => {
                try {
                  await launchCommand({ name: "shortlists", type: LaunchType.UserInitiated });
                } catch (err) {
                  await showFailureToast(err, { title: "Could not open Shortlists" });
                }
              }}
            />
          </EmptyState>
        )}
      </Grid>
    );
  }

  const current = shortlist.items.find((item) => item.componentId === selected) ?? shortlist.items[0];
  const isMixed = mixesFrameworks(shortlist.items);

  return (
    <Grid
      // Two options get larger tiles.
      columns={shortlist.items.length === 2 ? 2 : 3}
      aspectRatio="16/9"
      fit={Grid.Fit.Fill}
      isLoading={fetched.isLoading}
      onSelectionChange={setSelected}
      navigationTitle={isRoot ? undefined : `#${shortlist.id} ${titleOf(shortlist)}`}
      searchBarPlaceholder={titleOf(shortlist)}
    >
      <Grid.Section
        title={current && `${current.position}. ${current.reason ?? current.description ?? current.name}`}
        subtitle={[statusTag(shortlist).value, authorOf(shortlist), shortlist.note].filter(Boolean).join(" · ")}
      >
        {shortlist.items.map((item) => {
          const card = cardFromItem(item, favourites.has(item.componentId));
          const sourceId = sourceIdOf(card.id);
          const dye = dyeFor(sourceId, libraries?.find((library) => library.id === sourceId)?.dye);
          const isPicked = item.componentId === shortlist.pickedComponentId;
          return (
            <Grid.Item
              key={card.id}
              id={card.id}
              content={tile(card, dye, card.id === selected)}
              title={`${item.position}. ${item.name}`}
              subtitle={[isMixed && frameworkName(item.framework), item.reason ?? item.library]
                .filter(Boolean)
                .join(" · ")}
              keywords={[item.library, card.id]}
              quickLook={item.preview ? { path: item.preview, name: item.name } : undefined}
              accessory={isPicked ? pickedAccessory(shortlist) : card.favourite ? FAVOURITE : licenceAccessory(card)}
              actions={
                <ComponentActions
                  card={card}
                  quickLook
                  onFavouriteChange={(favourite) => {
                    favourites.set(card.id, favourite);
                    onFavouritesChange?.();
                  }}
                  onChange={() => {
                    favourites.revalidate();
                    onFavouritesChange?.();
                  }}
                  before={
                    <ActionPanel.Section>
                      {!isPicked && <PickAction shortlist={shortlist} item={item} onDecided={onDecided} />}
                      <PickWithNoteAction shortlist={shortlist} item={item} onDecided={onDecided} />
                      {shortlist.status !== "rejected" && <RejectAction shortlist={shortlist} onDecided={onDecided} />}
                    </ActionPanel.Section>
                  }
                >
                  <ShortlistSection
                    shortlist={shortlist}
                    onRefresh={refresh}
                    onRemoved={() => {
                      onChange?.();
                      if (isRoot) {
                        setLatest(undefined);
                        fetched.revalidate();
                      } else {
                        pop();
                      }
                    }}
                  />
                </ComponentActions>
              }
            />
          );
        })}
      </Grid.Section>
    </Grid>
  );
}

const FAVOURITE = { icon: { source: Icon.Star, tintColor: Color.Yellow }, tooltip: "Favorite" };

const pickedAccessory = ({ decidedBy }: Shortlist) => ({
  icon: { source: Icon.CheckCircle, tintColor: Color.Green },
  tooltip: decidedBy === "agent" ? "The agent chose this" : "You picked this",
});
