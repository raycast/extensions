import { Action, ActionPanel, Icon, LaunchType, Toast, Widget, getPreferenceValues, showToast } from "@raycast/api";
import { useCallback, useEffect, useRef, useState } from "react";
import { WidgetPlaybackResult, getWidgetPlaybackState } from "../core/sonos";
import { tryLaunchCommand } from "../core/utils";

interface Preferences {
  volumeStep: string;
}

const LIVE_POLL_INTERVAL_MS = 5000;
const TRANSITION_RETRY_DELAY_MS = 500;

export default function NowPlayingWidget() {
  const [result, setResult] = useState<WidgetPlaybackResult | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const mountedRef = useRef(true);
  const retryTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const loadState = useCallback(async (forceRefresh = false) => {
    try {
      const next = await getWidgetPlaybackState({ forceRefresh });
      if (!mountedRef.current) {
        return;
      }

      setResult(next);
      setIsLoading(false);

      if (next.status === "ok" && next.state.transportState === "TRANSITIONING") {
        if (retryTimerRef.current) {
          clearTimeout(retryTimerRef.current);
        }
        retryTimerRef.current = setTimeout(() => {
          void loadState(true);
        }, TRANSITION_RETRY_DELAY_MS);
      }
    } catch {
      if (!mountedRef.current) {
        return;
      }
      setResult({ status: "no-system" });
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    mountedRef.current = true;
    void loadState(false);

    const interval = setInterval(() => {
      void loadState(true);
    }, LIVE_POLL_INTERVAL_MS);

    return () => {
      mountedRef.current = false;
      clearInterval(interval);
      if (retryTimerRef.current) {
        clearTimeout(retryTimerRef.current);
      }
    };
  }, [loadState]);

  const coordinator = result?.status === "ok" ? result.coordinator : undefined;
  const media = result?.status === "ok" ? result.media : undefined;

  const handleTogglePlayback = useCallback(async () => {
    if (!coordinator) {
      return;
    }

    try {
      await coordinator.TogglePlayback();
      await loadState(true);
    } catch {
      await showToast({
        title: "Can't toggle playback in the current state",
        style: Toast.Style.Failure,
      });
    }
  }, [coordinator, loadState]);

  const handleNext = useCallback(async () => {
    if (!coordinator) {
      return;
    }

    try {
      await coordinator.Next();
      await loadState(true);
    } catch {
      await showToast({
        title: "The current media cannot be skipped",
        style: Toast.Style.Failure,
      });
    }
  }, [coordinator, loadState]);

  const handlePrevious = useCallback(async () => {
    if (!coordinator) {
      return;
    }

    try {
      await coordinator.Previous();
      await loadState(true);
    } catch {
      await showToast({
        title: "The current media cannot be skipped",
        style: Toast.Style.Failure,
      });
    }
  }, [coordinator, loadState]);

  const handleVolumeChange = useCallback(
    async (direction: 1 | -1) => {
      if (!coordinator) {
        return;
      }

      const preferences = getPreferenceValues<Preferences>();
      const step = Number(preferences.volumeStep || "2") * direction;

      try {
        const volume = await coordinator.SetRelativeGroupVolume(step);
        await showToast({
          style: Toast.Style.Success,
          title: `${direction > 0 ? "Increased" : "Decreased"} volume to ${volume}%`,
        });
      } catch {
        await showToast({
          style: Toast.Style.Failure,
          title: "Failed to adjust volume",
        });
      }
    },
    [coordinator],
  );

  const handleOpenSetGroup = useCallback(async () => {
    await tryLaunchCommand({
      name: "set-group",
      type: LaunchType.UserInitiated,
      failureMessage: `Failed to launch "Set Active Group"`,
    });
  }, []);

  const emptyState = (() => {
    if (result?.status === "no-system") {
      return <Widget.EmptyState title="No Sonos System Detected" subtitle="Check your network connection" />;
    }

    if (result?.status === "no-group") {
      return <Widget.EmptyState title="No Active Sonos Group" subtitle="Select a group to control" />;
    }

    return (
      <Widget.EmptyState
        title="Nothing Playing"
        subtitle={result?.groupName ? `Active group: ${result.groupName}` : "Start playback on Sonos"}
      />
    );
  })();

  const actions = (
    <ActionPanel>
      <Action title="Set Active Group" icon={Icon.SpeakerOn} onAction={handleOpenSetGroup} />
      {coordinator ? (
        <ActionPanel.Section title="Volume">
          <Action
            title="Increase Volume"
            icon={Icon.SpeakerUp}
            shortcut={{ modifiers: ["cmd"], key: "arrowUp" }}
            onAction={() => handleVolumeChange(1)}
          />
          <Action
            title="Decrease Volume"
            icon={Icon.SpeakerDown}
            shortcut={{ modifiers: ["cmd"], key: "arrowDown" }}
            onAction={() => handleVolumeChange(-1)}
          />
        </ActionPanel.Section>
      ) : null}
      <Action
        title="Refresh"
        icon={Icon.ArrowClockwise}
        shortcut={{ modifiers: ["cmd"], key: "r" }}
        onAction={() => loadState(true)}
      />
    </ActionPanel>
  );

  return (
    <Widget.Media
      isLoading={isLoading}
      media={media}
      onTogglePlayback={coordinator ? handleTogglePlayback : undefined}
      onNext={coordinator && media ? handleNext : undefined}
      onPrevious={coordinator && media ? handlePrevious : undefined}
      actions={actions}
    >
      {emptyState}
    </Widget.Media>
  );
}
