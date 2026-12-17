import { Action, ActionPanel, Icon, LaunchType, Widget, launchCommand } from "@raycast/api";
import { useEffect, useState } from "react";

import { PHOTOS_APP } from "./api/photos-app";
import { openInPhotos } from "./asset-flows";
import { type Failure, explainFailure } from "./failure";
import type { PhotoTile } from "./widget-data";

/** A card left open reads the library again this often, so a photo taken meanwhile shows up. */
const REREAD_MS = 60 * 1000;
/** A run must finish within 30 s: a read that takes longer fails, and the card says so. */
const READ_BUDGET_MS = 20 * 1000;

/** A widget's read, as its card shows it. */
export type WidgetRead<T> = {
  /** The last read that succeeded; kept when a later one fails. */
  data?: T;
  /** Why the last read failed, explained; none once a read succeeds. */
  failure?: Failure;
  isLoading: boolean;
};

type State<T> = { data?: T; failure?: Failure };

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

/**
 * Reads on mount and again every minute while the card is visible: Raycast refreshes only a hidden
 * card on the manifest's interval. A read that shows nothing new keeps the render, as a new one
 * would expire the action the user is about to pick. A failed read keeps what the card shows.
 *
 * Not `usePromise` with `revalidate` on a timer, as Lancetta's widgets do: its revalidate renders
 * twice per read (`isLoading` on, then a new `data`) even when nothing changed, and Raycast refuses
 * the previous card's actions after a render (Widgets API reference, Actions); and its failure
 * drops `data` (`set({ error, isLoading: false })`), so Library Stats couldn't keep its figures,
 * marked stale. The budget keeps a slow read inside the 30 s a widget run has.
 */
export function useWidgetRead<T>(read: (signal: AbortSignal) => Promise<T>, failureTitle: string): WidgetRead<T> {
  const [state, setState] = useState<State<T>>();

  useEffect(() => {
    const unmounted = new AbortController();
    let reading = false;
    const run = async () => {
      if (reading) return;
      reading = true;
      const signal = AbortSignal.any([unmounted.signal, AbortSignal.timeout(READ_BUDGET_MS)]);
      try {
        const data = await read(signal);
        if (!unmounted.signal.aborted) {
          setState((current) => (current && !current.failure && same(current.data, data) ? current : { data }));
        }
      } catch (error) {
        if (unmounted.signal.aborted) return;
        const failure = explainFailure(
          error,
          failureTitle,
          signal.aborted ? "Your Photos library took too long to answer." : undefined,
        );
        setState((current) => (current && same(current.failure, failure) ? current : { ...current, failure }));
      } finally {
        reading = false;
      }
    };
    void run();
    const timer = setInterval(run, REREAD_MS);
    return () => {
      unmounted.abort();
      clearInterval(timer);
    };
  }, []);

  return { ...state, isLoading: state === undefined };
}

/**
 * The card's own actions: the way out of a failure when there is one, then Search Photos for the
 * whole library, and Photos itself.
 */
export function CardActions({ failure }: { failure?: Failure }) {
  return (
    <ActionPanel>
      {failure?.action ? (
        <Action title={failure.action.title} icon={Icon.Gear} onAction={failure.action.onAction} />
      ) : null}
      <Action
        title="Search Photos"
        icon={Icon.MagnifyingGlass}
        onAction={() => launchCommand({ name: "search-photos", type: LaunchType.UserInitiated })}
      />
      <Action.Open title="Open Photos" icon={Icon.AppWindow} target={PHOTOS_APP} />
    </ActionPanel>
  );
}

/**
 * A card of photo tiles. A click shows the item in Photos: it takes a second whatever the item,
 * where copying an edited or long video means an export that can outlast the half minute a widget
 * action has.
 */
export function PhotoTilesCard({
  read,
  empty,
}: {
  read: (signal: AbortSignal) => Promise<PhotoTile[]>;
  /** What an empty library shows: its title and what would fill the card. */
  empty: { title: string; subtitle: string };
}) {
  const { data: tiles, failure, isLoading } = useWidgetRead(read, "Couldn't read your library");
  return (
    <Widget.List isLoading={isLoading} layout={Widget.List.Layout.Tiles} actions={<CardActions failure={failure} />}>
      <Widget.EmptyState
        title={failure?.title ?? (isLoading ? "Reading your library…" : empty.title)}
        subtitle={failure?.message ?? (isLoading ? undefined : empty.subtitle)}
      />
      {tiles?.map((tile) => (
        <Widget.List.Item
          key={tile.id}
          id={tile.id}
          title={tile.title}
          subtitle={tile.subtitle}
          icon={{ value: tile.icon, tooltip: tile.tooltip }}
          accessories={tile.accessories}
          actions={
            <ActionPanel>
              <Action
                title="Open in Photos"
                icon={Icon.AppWindow}
                onAction={() => openInPhotos({ id: tile.photosId })}
              />
            </ActionPanel>
          }
        />
      ))}
    </Widget.List>
  );
}
