import { EntityPickerSubmenu, pickStates, useWidgetSelection } from "@components/widget/selection";
import { OpenCommandAction, useWidgetDomainStates, WidgetEmptyState } from "@components/widget/utils";
import { ha } from "@lib/common";
import { State } from "@lib/haapi";
import { getFriendlyName } from "@lib/utils";
import { ActionPanel, Widget } from "@raycast/api";

// MediaPlayerEntityFeature
const FEATURE_PAUSE = 1;
const FEATURE_PREVIOUS = 16;
const FEATURE_NEXT = 32;
const FEATURE_PLAY = 16384;

function media(state: State) {
  const { attributes } = state;
  const artwork: string | undefined = attributes.entity_picture;
  const observedAt = Date.parse(attributes.media_position_updated_at);
  return {
    title: String(attributes.media_title),
    artist: [attributes.media_artist, getFriendlyName(state)].filter(Boolean).join(" · "),
    artwork: artwork?.startsWith("/") ? ha.urlJoin(artwork) : artwork,
    duration: attributes.media_duration,
    position: Math.max(attributes.media_position ?? 0, 0),
    observedAt: Number.isNaN(observedAt) ? Date.now() : observedAt,
    isPlaying: state.state === "playing",
  };
}

export default function MediaPlayerWidget() {
  const { states, error, isLoading } = useWidgetDomainStates("media_player");
  const [selected, setSelected] = useWidgetSelection("media-player");
  const players = pickStates(states, ["media_player.*"], selected).filter((s) => s.attributes.media_title);
  const player = players.find((s) => s.state === "playing") ?? players.find((s) => s.state === "paused");
  const features: number = player?.attributes.supported_features ?? 0;
  return (
    <Widget.Media
      isLoading={isLoading}
      media={player && media(player)}
      onTogglePlayback={
        player && features & (FEATURE_PLAY | FEATURE_PAUSE)
          ? async () => {
              await ha.playPauseMedia(player.entity_id);
            }
          : undefined
      }
      onNext={
        player && features & FEATURE_NEXT
          ? async () => {
              await ha.nextMedia(player.entity_id);
            }
          : undefined
      }
      onPrevious={
        player && features & FEATURE_PREVIOUS
          ? async () => {
              await ha.previousMedia(player.entity_id);
            }
          : undefined
      }
      actions={
        <ActionPanel>
          <OpenCommandAction name="mediaplayers" title="Show All Media Players" />
          <EntityPickerSubmenu
            multiple
            title="Choose Media Players"
            candidates={states?.filter((s) => s.entity_id.startsWith("media_player."))}
            selected={selected}
            onChange={setSelected}
          />
        </ActionPanel>
      }
    >
      <WidgetEmptyState error={error} title="Nothing playing" />
    </Widget.Media>
  );
}
