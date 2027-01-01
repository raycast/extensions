import {
  Action,
  ActionPanel,
  Color,
  Icon,
  List,
  openExtensionPreferences,
  useNavigation,
} from "@raycast/api";
import { useLayoutEffect, useRef, useState, useSyncExternalStore } from "react";
import { volumeTarget } from "../lib/control";
import { parseSetVolumeInput } from "../lib/format";
import type { useReceiver } from "../lib/use-receiver";

type Receiver = ReturnType<typeof useReceiver>;

export function volumeState({
  status,
  limit,
  loading,
  error,
  refresh,
  run,
}: Receiver) {
  return { volume: status?.volume, limit, loading, error, refresh, run };
}

type VolumeState = ReturnType<typeof volumeState>;

// Action.Push keeps its original props. Share Remote's updates and command
// queue with the pushed picker without starting another receiver connection.
export function createVolumeStore(initial: VolumeState) {
  let snapshot = initial;
  const listeners = new Set<() => void>();
  return {
    getSnapshot: () => snapshot,
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    update(next: VolumeState) {
      snapshot = next;
      for (const listener of listeners) listener();
    },
  };
}

export function useVolumeStore(receiver: Receiver) {
  const state = volumeState(receiver);
  const [store] = useState(() => createVolumeStore(state));
  const { volume, limit, loading, error, refresh, run } = state;
  useLayoutEffect(() => {
    store.update({ volume, limit, loading, error, refresh, run });
  }, [store, volume, limit, loading, error, refresh, run]);
  return store;
}

export function RemoteVolumePicker({
  store,
}: {
  store: ReturnType<typeof createVolumeStore>;
}) {
  const receiver = useSyncExternalStore(store.subscribe, store.getSnapshot);
  return <VolumePicker receiver={receiver} navigationTitle="Set Volume" />;
}

export function VolumePicker({
  receiver,
  navigationTitle,
  onSuccess,
}: {
  receiver: VolumeState;
  navigationTitle?: string;
  onSuccess?: (volume: number | null) => Promise<void>;
}) {
  const { pop } = useNavigation();
  const [search, setSearch] = useState("");
  const [sending, setSending] = useState(false);
  const pending = useRef(false);
  const { limit, loading } = receiver;
  const current = receiver.volume;
  const input = search.trim();

  function content() {
    if (sending) {
      return <List.EmptyView icon={Icon.SpeakerHigh} title="Setting volume…" />;
    }
    const incomplete =
      !input || input === "+" || input === "-" || input === "−";
    if (limit === undefined || (current == null && incomplete)) {
      if (loading) {
        return (
          <List.EmptyView icon={Icon.SpeakerHigh} title="Reading volume…" />
        );
      }
      return (
        <List.EmptyView
          icon={Icon.ExclamationMark}
          title={
            limit === undefined
              ? "Volume unavailable"
              : "Current volume unavailable"
          }
          description={
            receiver.error ?? "The receiver did not report a volume."
          }
          actions={
            <ActionPanel>
              <Action
                title="Retry"
                icon={Icon.ArrowClockwise}
                onAction={receiver.refresh}
              />
              <Action
                title="Open Extension Preferences"
                icon={Icon.Gear}
                onAction={openExtensionPreferences}
              />
            </ActionPanel>
          }
        />
      );
    }
    const hint = `Enter a level from 0 to ${limit}, or adjust by steps with +4 or -4.`;
    if (incomplete) {
      return (
        <List.EmptyView
          icon={Icon.SpeakerHigh}
          title={`Volume ${current}`}
          description={hint}
        />
      );
    }
    try {
      const action = parseSetVolumeInput(input, limit);
      const relative = typeof action === "number";
      const target = relative
        ? current == null
          ? null
          : volumeTarget(current, action, limit)
        : Number(input);
      const title = relative
        ? `${action > 0 ? "Increase" : "Decrease"} by ${Math.abs(action)}`
        : `Set volume to ${target}`;
      const preview =
        current != null && target != null
          ? `${current} → ${target}`
          : undefined;

      async function apply() {
        if (pending.current) return;
        pending.current = true;
        setSending(true);
        try {
          // Re-read the live level for relative changes instead of sending the preview.
          const { sent, status } = await receiver.run(action);
          if (!sent) return;
          setSearch("");
          if (onSuccess) await onSuccess(status?.volume ?? null);
          else pop();
        } finally {
          pending.current = false;
          setSending(false);
        }
      }

      return (
        <List.Item
          icon={Icon.SpeakerHigh}
          title={title}
          subtitle={`Limit ${limit}`}
          accessories={
            preview ? [{ tag: { value: preview, color: Color.Blue } }] : []
          }
          actions={
            loading ? undefined : (
              <ActionPanel>
                <Action
                  title="Set Volume"
                  icon={Icon.SpeakerHigh}
                  onAction={apply}
                />
              </ActionPanel>
            )
          }
        />
      );
    } catch (error) {
      return (
        <List.EmptyView
          icon={Icon.ExclamationMark}
          title={error instanceof Error ? error.message : "Invalid volume"}
          description={hint}
        />
      );
    }
  }

  return (
    <List
      isLoading={sending || loading}
      navigationTitle={navigationTitle}
      filtering={false}
      searchText={search}
      onSearchTextChange={setSearch}
      searchBarPlaceholder="Enter a level or adjustment (prefix with −/+)"
    >
      {content()}
    </List>
  );
}
