import { Action, ActionPanel, Icon, Widget } from "@raycast/api";
import { useEffect, useRef, useState } from "react";
import { WiiMAPI } from "../wiim/api";
import { resolveDevice } from "../wiim/discovery";
import type { MetaInfo } from "../wiim/types";
import { toWidgetMedia, type WidgetMedia } from "./to-media";
import { getVolumeStep } from "../wiim/preferences";

// Raycast animates the playback progress from `position` and `observedAt`, so this loop only
// picks up changes made outside the widget, such as a new track or a pause in the WiiM app.
const STATE_SYNC_INTERVAL_MS = 3000;

type EmptyState = { title: string; subtitle: string };

const NOTHING_PLAYING: EmptyState = {
  title: "Nothing Playing",
  subtitle: "Start playback on your WiiM device.",
};

const DEVICE_UNREACHABLE: EmptyState = {
  title: "WiiM Device Unreachable",
  subtitle: "Make sure the device is powered on and on the same network.",
};

// A widget that shows the current track playing on a WiiM device, with playback controls.
// Shows an empty state when nothing is playing or the device is unreachable.
// Updates automatically at a regular interval.
export default function CurrentTrack() {
  const [isLoading, setIsLoading] = useState(true);
  const [media, setMedia] = useState<WidgetMedia>();
  const [emptyState, setEmptyState] = useState<EmptyState>(NOTHING_PLAYING);
  const [tick, setTick] = useState(0);
  const apiRef = useRef<WiiMAPI | undefined>(undefined);
  const lastMetaRef = useRef<MetaInfo | undefined>(undefined);
  const step = getVolumeStep();

  useEffect(() => {
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | undefined;

    void (async () => {
      try {
        apiRef.current ??= new WiiMAPI(await resolveDevice());

        const [meta, status] = await Promise.all([apiRef.current.getMetaInfo(), apiRef.current.getPlayerStatus()]);
        if (cancelled) return;

        const hasTrack = Boolean(meta.title || meta.subtitle);
        let effectiveMeta = meta;
        if (hasTrack) {
          lastMetaRef.current = meta;
        } else if (status.status === "pause") {
          // Some sources clear metadata while paused, so keep the last known track visible.
          effectiveMeta = lastMetaRef.current ?? meta;
        } else {
          // Playing or stopped without metadata (e.g. line-in, or a complete stop) must not
          // reuse the previously cached track.
          lastMetaRef.current = undefined;
        }
        setMedia(toWidgetMedia(effectiveMeta, status, Date.now()));
        setEmptyState(NOTHING_PLAYING);
      } catch {
        if (cancelled) return;
        setMedia(undefined);
        setEmptyState(DEVICE_UNREACHABLE);
      } finally {
        if (!cancelled) {
          setIsLoading(false);
          timer = setTimeout(() => setTick((n) => n + 1), STATE_SYNC_INTERVAL_MS);
        }
      }
    })();

    return () => {
      cancelled = true;
      if (timer) clearTimeout(timer);
    };
  }, [tick]);

  const runAction = async (action: (api: WiiMAPI) => Promise<void>) => {
    const api = apiRef.current;
    if (!api) return;

    try {
      await action(api);
    } finally {
      setTick((n) => n + 1);
    }
  };

  const isPlaying = media?.isPlaying ?? false;

  return (
    <Widget.Media
      isLoading={isLoading}
      media={media}
      actions={
        emptyState === DEVICE_UNREACHABLE ? (
          <ActionPanel>
            <Action title="Retry" icon={Icon.ArrowClockwise} onAction={() => setTick((n) => n + 1)} />
          </ActionPanel>
        ) : (
          <ActionPanel>
            <Action
              title={isPlaying ? "Pause" : "Play"}
              icon={isPlaying ? Icon.Pause : Icon.Play}
              onAction={() => runAction((api) => api.togglePlayPause())}
            />
            <Action
              title="Volume up"
              icon={Icon.SpeakerHigh}
              shortcut={{ modifiers: ["alt"], key: "arrowUp" }}
              onAction={() => runAction((api) => api.volumeUp(step))}
            />
            <Action
              title="Volume Down"
              icon={Icon.SpeakerLow}
              shortcut={{ modifiers: ["alt"], key: "arrowDown" }}
              onAction={() => runAction((api) => api.volumeDown(step))}
            />
          </ActionPanel>
        )
      }
      onTogglePlayback={() => runAction((api) => api.togglePlayPause())}
      onNext={() => runAction((api) => api.next())}
      onPrevious={() => runAction((api) => api.previous())}
    >
      <Widget.EmptyState title={emptyState.title} subtitle={emptyState.subtitle} />
    </Widget.Media>
  );
}
