import { Action, ActionPanel, environment, Grid, Icon, showToast, Toast, useNavigation } from "@raycast/api";
import { type ReactElement, useMemo, useRef } from "react";
import { type Kind, play } from "../music";
import NowPlaying from "../now-playing";
import { type Cover, offerPicture } from "../picture";
import { inZone, refreshMenuBar, showFailure } from "../run";
import type { Offer } from "../screens";
import { useCovers } from "../use-covers";
import { keywords, Refusal, shorten } from "../view";
import { MoreActions } from "./more-actions";

type Item = Offer["items"][number];

const QUEUED: Kind[] = ["album", "track", "playlist"];

type TileProps = { item: Item; number: number; cover?: Cover; actions: ReactElement };

function Tile({ item, number, cover, actions }: TileProps) {
  const { title, about } = item;
  const isDark = environment.appearance === "dark";
  const source = useMemo(
    () => offerPicture({ number, title, about }, { isDark, cover }),
    [number, title, about, cover],
  );
  // One or two digits mean the number of a tile, and not of a symphony.
  const words = keywords([title, about]).filter((word) => /\p{L}|\d{3}/u.test(word));
  return (
    <Grid.Item
      content={{ value: source, tooltip: [title, about].filter(Boolean).join("\n") }}
      keywords={[`${number}`, ...words]}
      actions={actions}
    />
  );
}

/** Shows what fits a request to the AI side by side, and plays the one that is chosen. */
export function ChooseMusic({ zone, isMuted, items }: Offer) {
  const { push } = useNavigation();
  const covers = useCovers(items.map(({ cover }) => cover));
  const isStarting = useRef(false);

  const start = async ({ about, cover, ...music }: Item, wanted?: string, done?: string) => {
    // Roon takes seconds for a search, enough to press again.
    if (isStarting.current) return;
    isStarting.current = true;
    const toast = await showToast({ style: Toast.Style.Animated, title: shorten(music.title), message: zone.name });
    try {
      await inZone(async (roon, target) => {
        // A room has joined or left since the screen named the zone.
        if (target.display_name !== zone.name) {
          throw new Refusal("zone", `${zone.name} is now ${target.display_name}. Ask Raycast AI again.`);
        }
        return play(roon, target, music, wanted);
      }, zone);
      if (done) {
        toast.style = Toast.Style.Success;
        toast.message = `${done} in ${zone.name}`;
      } else {
        await toast.hide();
        push(<NowPlaying launchContext={{ started: { title: music.title, about, cover, zone } }} />);
      }
      await refreshMenuBar();
    } catch (error) {
      await showFailure(error);
    } finally {
      isStarting.current = false;
    }
  };

  return (
    <Grid
      navigationTitle="Choose Music"
      searchBarPlaceholder={`Choose what to play in ${zone.name}${isMuted ? " (Muted)" : ""}`}
      columns={3}
      aspectRatio="2/3"
      fit={Grid.Fit.Fill}
    >
      {items.map((item, index) => (
        <Tile
          key={`${index}`}
          item={item}
          number={index + 1}
          cover={covers[index]}
          actions={
            <ActionPanel>
              <Action title="Play" icon={Icon.Play} onAction={() => start(item)} />
              {/* Roon queues nothing else. */}
              {QUEUED.includes(item.kind) ? <MoreActions onAction={(name, done) => start(item, name, done)} /> : null}
            </ActionPanel>
          }
        />
      ))}
    </Grid>
  );
}
