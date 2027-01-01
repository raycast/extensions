import { Action, ActionPanel, Color, Form, Icon, Keyboard, List, showToast, Toast, useNavigation } from "@raycast/api";
import { showFailureToast, usePromise } from "@raycast/utils";
import { useState } from "react";
import { adjustVolume, getState, percent, setVolume, VOLUME_STEP_DELTA, VOLUMES } from "./audio-logic";
import { getSoundIcon, volumeBar } from "./sound-theme";
import { findSound } from "./sounds";

const decreaseShortcut: Keyboard.Shortcut = {
  macOS: { modifiers: ["cmd"], key: "-" },
  Windows: { modifiers: ["ctrl"], key: "-" },
};

// `=` is the unshifted `+ / =` key next to `-` on macOS keyboards, so ⌘ + that key works without holding Shift.
const increaseShortcut: Keyboard.Shortcut = {
  macOS: { modifiers: ["cmd"], key: "=" },
  Windows: { modifiers: ["ctrl"], key: "=" },
};

const customShortcut: Keyboard.Shortcut = {
  macOS: { modifiers: ["cmd", "shift"], key: "c" },
  Windows: { modifiers: ["ctrl", "shift"], key: "c" },
};

function parseTypedVolume(raw: string): { kind: "empty" } | { kind: "valid"; value: number } | { kind: "invalid" } {
  const trimmed = raw.trim();
  if (!trimmed) return { kind: "empty" };
  const match = /^(\d{1,3})\s*%?$/.exec(trimmed);
  if (!match) return { kind: "invalid" };
  const num = Number(match[1]);
  if (!Number.isFinite(num) || num < 5 || num > 100) return { kind: "invalid" };
  return { kind: "valid", value: num };
}

function validateVolumeField(raw: string): string | undefined {
  const trimmed = raw.trim();
  if (!trimmed) return "Volume is required";
  if (!/^\d{1,3}$/.test(trimmed)) return "Enter a whole number from 5 to 100";
  const level = Number(trimmed);
  if (!Number.isFinite(level) || level < 5 || level > 100) return "Enter a number from 5 to 100";
  return undefined;
}

function CustomVolumeForm({
  initialValue,
  onSave,
}: {
  initialValue: number;
  onSave: (volume: number) => Promise<void>;
}) {
  const { pop } = useNavigation();
  const [volumeError, setVolumeError] = useState<string | undefined>();

  async function handleSubmit(values: { volumeLevel: string }) {
    const validationError = validateVolumeField(values.volumeLevel);
    if (validationError) {
      setVolumeError(validationError);
      return;
    }
    const level = Number(values.volumeLevel.trim());
    try {
      await onSave(level / 100);
      await showToast({ style: Toast.Style.Success, title: `Volume set to ${level}%` });
      pop();
    } catch (e) {
      await showFailureToast(e, { title: "Rain Sounds" });
    }
  }

  return (
    <Form
      navigationTitle="Set Volume"
      actions={
        <ActionPanel>
          <Action.SubmitForm title="Apply Volume" onSubmit={handleSubmit} />
        </ActionPanel>
      }
    >
      <Form.TextField
        id="volumeLevel"
        title="Volume (5–100%)"
        defaultValue={String(Math.round(initialValue * 100))}
        placeholder="e.g. 60"
        error={volumeError}
        onChange={() => {
          if (volumeError) setVolumeError(undefined);
        }}
        onBlur={(event) => setVolumeError(validateVolumeField(event.target.value ?? ""))}
        autoFocus
      />
    </Form>
  );
}

export default function Command() {
  const { data: state, error, isLoading, revalidate } = usePromise(async () => getState());
  const [searchText, setSearchText] = useState("");
  const { push } = useNavigation();

  if (error) {
    return (
      <List isLoading={isLoading} searchBarPlaceholder="Could not load volume">
        <List.EmptyView
          icon={Icon.ExclamationMark}
          title="Could not load current volume"
          description={error.message}
          actions={
            <ActionPanel>
              <Action title="Retry" icon={Icon.ArrowClockwise} onAction={revalidate} />
            </ActionPanel>
          }
        />
      </List>
    );
  }

  const volume = state?.volume ?? 0.5;
  const playingSound = state?.playingId && state.pid ? findSound(state.playingId) : undefined;
  const typed = parseTypedVolume(searchText);

  async function apply(label: string, fn: () => Promise<void>, clearSearch = false) {
    const toast = await showToast({ style: Toast.Style.Animated, title: label });
    try {
      await fn();
      toast.style = Toast.Style.Success;
      toast.title = label;
      if (clearSearch) setSearchText("");
    } catch (e) {
      toast.hide();
      await showFailureToast(e, { title: "Rain Sounds" });
    } finally {
      revalidate();
    }
  }

  function volumeStepActions(primaryAction?: React.ReactNode) {
    return (
      <ActionPanel>
        {primaryAction}
        <ActionPanel.Section title="Adjust Volume">
          <Action
            title="Increase Volume (+5%)"
            icon={Icon.SpeakerUp}
            shortcut={increaseShortcut}
            onAction={() =>
              apply("Adjusting volume", async () => {
                const { volume: next } = await adjustVolume(VOLUME_STEP_DELTA);
                await showToast({ style: Toast.Style.Success, title: `Volume ${percent(next)}` });
              })
            }
          />
          <Action
            title="Decrease Volume (-5%)"
            icon={Icon.SpeakerDown}
            shortcut={decreaseShortcut}
            onAction={() =>
              apply("Adjusting volume", async () => {
                const { volume: next } = await adjustVolume(-VOLUME_STEP_DELTA);
                await showToast({ style: Toast.Style.Success, title: `Volume ${percent(next)}` });
              })
            }
          />
          <Action
            title="Set Custom Volume…"
            icon={Icon.Pencil}
            shortcut={customShortcut}
            onAction={() =>
              push(
                <CustomVolumeForm
                  initialValue={volume}
                  onSave={async (v) => {
                    await setVolume(v);
                    revalidate();
                  }}
                />,
              )
            }
          />
        </ActionPanel.Section>
      </ActionPanel>
    );
  }

  const searchPlaceholder = playingSound
    ? `Playing ${playingSound.label} (${percent(volume)}) — type a volume (5–100) or pick a preset…`
    : `Current volume: ${percent(volume)} — type a volume (5–100) or pick a preset…`;

  const visiblePresets =
    typed.kind === "empty"
      ? VOLUMES
      : VOLUMES.filter((v) => String(Math.round(v * 100)).includes(searchText.replace("%", "").trim()));

  return (
    <List
      isLoading={isLoading}
      searchBarPlaceholder={searchPlaceholder}
      searchText={searchText}
      onSearchTextChange={setSearchText}
      filtering={false}
    >
      {typed.kind === "valid" && (
        <List.Section title="Custom Volume">
          <List.Item
            title={`Set Volume to ${typed.value}%`}
            subtitle={volumeBar(typed.value / 100)}
            icon={{ source: Icon.SpeakerHigh, tintColor: Color.Blue }}
            accessories={[{ tag: { value: "Press ↵", color: Color.Blue } }]}
            actions={volumeStepActions(
              <Action
                title={`Set Volume to ${typed.value}%`}
                icon={Icon.Checkmark}
                onAction={() => apply(`Volume ${typed.value}%`, () => setVolume(typed.value / 100), true)}
              />,
            )}
          />
        </List.Section>
      )}

      {typed.kind === "invalid" && (
        <List.Section title="Custom Volume">
          <List.Item
            title="Enter a number from 5 to 100"
            subtitle="Example: 35 or 80%"
            icon={{ source: Icon.ExclamationMark, tintColor: Color.Orange }}
            actions={volumeStepActions()}
          />
        </List.Section>
      )}

      {typed.kind === "empty" && (
        <List.Section title={playingSound ? "Now Playing" : "Volume"} subtitle={volumeBar(volume)}>
          <List.Item
            title={playingSound ? playingSound.label : "Volume"}
            subtitle={playingSound ? "Adjusts the currently playing sound" : "Applies to the next sound you play"}
            icon={playingSound ? getSoundIcon(playingSound.id) : { source: Icon.SpeakerHigh, tintColor: Color.Blue }}
            accessories={[
              ...(playingSound ? [{ tag: { value: "Playing", color: Color.Green } }] : []),
              { tag: { value: percent(volume), color: Color.Blue } },
            ]}
            actions={volumeStepActions()}
          />
        </List.Section>
      )}

      {visiblePresets.length > 0 && (
        <List.Section title="Presets">
          {visiblePresets.map((v) => (
            <List.Item
              key={v}
              title={percent(v)}
              subtitle={volumeBar(v)}
              icon={v === volume ? { source: Icon.Checkmark, tintColor: Color.Green } : Icon.SpeakerOn}
              accessories={v === volume ? [{ tag: { value: "Active", color: Color.Green } }] : undefined}
              actions={volumeStepActions(
                <Action
                  title={`Set Volume to ${percent(v)}`}
                  icon={Icon.SpeakerOn}
                  onAction={() => apply(`Volume ${percent(v)}`, () => setVolume(v), true)}
                />,
              )}
            />
          ))}
        </List.Section>
      )}
    </List>
  );
}
