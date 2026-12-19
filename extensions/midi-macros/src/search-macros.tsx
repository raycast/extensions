import {
  Action,
  ActionPanel,
  Alert,
  closeMainWindow,
  Color,
  confirmAlert,
  Icon,
  Keyboard,
  List,
  showHUD,
} from "@raycast/api";
import { createDeeplink, showFailureToast, useCachedPromise } from "@raycast/utils";
import { TransferActions } from "./components/TransferActions";
import { useEffect } from "react";
import CreateMacro from "./create-macro";
import { describe } from "./core/errors";
import type { Device, Preset } from "./core/model";
import { portRemaps } from "./core/matching";
import { devicesSentTo, encodePreset, summarizeSend } from "./core/preset";
import { listDestinations, send } from "./midi-bridge";
import { deletePreset, loadStore, savePortRemaps, upsertPreset } from "./storage";

/**
 * Search Macros: the primary stage view. Pinned macros sort to the top, and the default
 * action fires the selected macro the same way Fire Macro does. The ActionPanel also carries edit,
 * duplicate, pin/unpin, delete, and a Create Quicklink that encodes a Fire Macro deeplink so a
 * macro can be bound to a Raycast hotkey. Macros are stored as `Preset`s internally.
 */
export default function Command() {
  const { data, isLoading, revalidate, error } = useCachedPromise(async () => {
    const store = await loadStore();
    return { presets: store.presets, devices: store.devices };
  });

  useEffect(() => {
    if (error) {
      showFailureToast(error, { title: "Could not load macros" });
    }
  }, [error]);

  const presets = data?.presets ?? [];
  const devices = data?.devices ?? [];

  // Surfaced in place of the empty view when the load fails, keeping any cached rows visible.
  const retryAction = (
    <Action
      title="Retry"
      icon={Icon.ArrowClockwise}
      onAction={revalidate}
      shortcut={Keyboard.Shortcut.Common.Refresh}
    />
  );

  const pinned = presets.filter((preset) => preset.pinned);
  const unpinned = presets.filter((preset) => !preset.pinned);

  const createAction = (
    <Action.Push
      title="Create Macro"
      icon={Icon.Plus}
      target={<CreateMacro onSaved={revalidate} />}
      shortcut={Keyboard.Shortcut.Common.New}
    />
  );

  function renderItem(preset: Preset) {
    return (
      <List.Item
        key={preset.id}
        icon={preset.pinned ? Icon.Tack : Icon.Music}
        title={preset.name}
        keywords={preset.tags}
        accessories={preset.tags.map((tag) => ({ tag: { value: tag, color: Color.SecondaryText } }))}
        actions={
          <ActionPanel>
            <Action title="Fire Macro" icon={Icon.Bolt} onAction={() => firePreset(preset, devices)} />
            <Action.Push
              title="Edit Macro"
              icon={Icon.Pencil}
              target={<CreateMacro preset={preset} onSaved={revalidate} />}
              shortcut={Keyboard.Shortcut.Common.Edit}
            />
            <Action
              title="Duplicate Macro"
              icon={Icon.Duplicate}
              shortcut={{ modifiers: ["cmd"], key: "d" }}
              onAction={async () => {
                await duplicatePreset(preset);
                revalidate();
              }}
            />
            <Action
              title={preset.pinned ? "Unpin Macro" : "Pin Macro"}
              icon={preset.pinned ? Icon.TackDisabled : Icon.Tack}
              shortcut={Keyboard.Shortcut.Common.Pin}
              onAction={async () => {
                await upsertPreset({ ...preset, pinned: !preset.pinned });
                revalidate();
              }}
            />
            <Action.CreateQuicklink
              title="Create Quicklink"
              icon={Icon.Link}
              quicklink={{
                name: `Fire ${preset.name}`,
                link: createDeeplink({
                  command: "fire-macro",
                  context: { presetId: preset.id },
                }),
              }}
            />
            {createAction}
            <Action
              title="Delete Macro"
              icon={Icon.Trash}
              style={Action.Style.Destructive}
              shortcut={{ modifiers: ["ctrl"], key: "x" }}
              onAction={async () => {
                if (await confirmDeletePreset(preset)) {
                  revalidate();
                }
              }}
            />
            <TransferActions revalidate={revalidate} />
          </ActionPanel>
        }
      />
    );
  }

  return (
    <List isLoading={isLoading} searchBarPlaceholder="Search macros by name or tag">
      {error ? (
        <List.EmptyView
          title="Could not load macros"
          description={describe(error)}
          icon={Icon.ExclamationMark}
          actions={
            <ActionPanel>
              {retryAction}
              {createAction}
              <TransferActions revalidate={revalidate} />
            </ActionPanel>
          }
        />
      ) : isLoading ? null : (
        // Only once loaded, so "No macros yet" never flashes before the saved data arrives.
        <List.EmptyView
          title="No macros yet"
          description="Build a macro from a list of MIDI steps."
          icon={Icon.Music}
          actions={
            <ActionPanel>
              {createAction}
              <TransferActions revalidate={revalidate} />
            </ActionPanel>
          }
        />
      )}
      <List.Section title="Pinned">{pinned.map(renderItem)}</List.Section>
      <List.Section title="All">{unpinned.map(renderItem)}</List.Section>
    </List>
  );
}

/**
 * Fires a macro exactly as Fire Macro does: close the window, encode against the live
 * destinations, send, and report via HUD. Any failure before or during the send becomes a
 * describe-error HUD rather than a thrown, swallowed error.
 */
async function firePreset(preset: Preset, devices: Device[]) {
  await closeMainWindow();
  try {
    const destinations = await listDestinations();
    const encoded = encodePreset(preset, devices, destinations);
    const results = await send(encoded.messages);
    await savePortRemaps(portRemaps(devicesSentTo(devices, encoded), destinations));
    await showHUD(summarizeSend(preset.name, encoded, results));
  } catch (error) {
    await showHUD(`${preset.name}: failed. ${describe(error)}`);
  }
}

/** Deep-copies a macro under a new id and a " copy" name so the original is untouched. */
async function duplicatePreset(preset: Preset) {
  const copy: Preset = {
    ...structuredClone(preset),
    id: crypto.randomUUID(),
    name: `${preset.name} copy`,
  };
  await upsertPreset(copy);
}

async function confirmDeletePreset(preset: Preset): Promise<boolean> {
  const confirmed = await confirmAlert({
    title: `Delete "${preset.name}"?`,
    message: "This cannot be undone.",
    primaryAction: { title: "Delete", style: Alert.ActionStyle.Destructive },
  });
  if (!confirmed) {
    return false;
  }
  await deletePreset(preset.id);
  return true;
}
