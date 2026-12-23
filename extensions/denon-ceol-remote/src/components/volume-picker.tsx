import {
  Action,
  ActionPanel,
  Color,
  Icon,
  List,
  useNavigation,
} from "@raycast/api";
import { useLayoutEffect, useRef, useState, useSyncExternalStore } from "react";
import { volumeTarget } from "../lib/control";
import { parseSetVolumeInput } from "../lib/format";
import type { useReceiver } from "../lib/use-receiver";

type Receiver = ReturnType<typeof useReceiver>;

// Action.Push keeps its original props. Share Remote's updates and command
// queue with the pushed picker without starting another receiver connection.
export function createVolumeStore(initial: Receiver) {
  let snapshot = initial;
  const listeners = new Set<() => void>();
  return {
    getSnapshot: () => snapshot,
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    update(receiver: Receiver) {
      snapshot = receiver;
      for (const listener of listeners) listener();
    },
  };
}

export function useVolumeStore(receiver: Receiver) {
  const [store] = useState(() => createVolumeStore(receiver));
  useLayoutEffect(() => store.update(receiver), [store, receiver]);
  return store;
}

export function RemoteVolumePicker({
  store,
}: {
  store: ReturnType<typeof createVolumeStore>;
}) {
  const receiver = useSyncExternalStore(store.subscribe, store.getSnapshot);
  return <VolumePicker receiver={receiver} />;
}

export function VolumePicker({
  receiver,
  onSuccess,
}: {
  receiver: Receiver;
  onSuccess?: (volume: number | null) => Promise<void>;
}) {
  const { pop } = useNavigation();
  const [search, setSearch] = useState("");
  const [sending, setSending] = useState(false);
  const pending = useRef(false);
  const { limit, loading } = receiver;
  const current = receiver.status?.volume;
  const input = search.trim();

  function content() {
    if (limit === undefined) {
      return (
        <List.EmptyView
          icon={Icon.SpeakerHigh}
          title={loading ? "Reading volume…" : "Volume unavailable"}
          description={receiver.error ?? undefined}
        />
      );
    }
    const hint = `Enter a level from 0 to ${limit}, or adjust by steps with +4 or -4.`;
    if (!input || input === "+" || input === "-" || input === "−") {
      return (
        <List.EmptyView
          icon={Icon.SpeakerHigh}
          title={
            current == null
              ? loading
                ? "Reading volume…"
                : "Current volume unavailable"
              : `Volume ${current}`
          }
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
            sending || loading ? undefined : (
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
      navigationTitle={onSuccess ? undefined : "Set Volume"}
      filtering={false}
      searchText={search}
      onSearchTextChange={setSearch}
      searchBarPlaceholder="Enter a level or adjustment (prefix with −/+)"
    >
      {content()}
    </List>
  );
}
