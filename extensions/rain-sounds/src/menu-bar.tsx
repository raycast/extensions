import {
  Color,
  getPreferenceValues,
  Icon,
  Keyboard,
  launchCommand,
  LaunchType,
  MenuBarExtra,
  showHUD,
} from "@raycast/api";
import { useState } from "react";
import { adjustVolume, getState, percent, setVolume, stopSound, toggleSound, VOLUMES } from "./audio-logic";
import { getFavorites } from "./favorites";
import { getSoundIcon } from "./sound-theme";
import { findSound, FIRE_SOUND_ID, RAIN_SOUND_ID } from "./sounds";

function errorMessage(error: unknown): string {
  if (error instanceof Error && error.message) return error.message;
  return "Something went wrong";
}

async function open(name: string) {
  try {
    await launchCommand({ name, type: LaunchType.UserInitiated });
  } catch (error) {
    console.error(`Failed to launch ${name}:`, error);
    await showHUD(`Rain Sounds: ${errorMessage(error)}`);
  }
}

export default function Command() {
  // Always read live validated process state on render so stale/stopped sounds never appear.
  const [, setTick] = useState(0);
  const state = getState();
  const favorites = getFavorites();
  const { showMenuBarIcon } = getPreferenceValues<Preferences.MenuBar>();

  const playingSound = state.playingId && state.pid ? findSound(state.playingId) : undefined;

  if (!showMenuBarIcon || !playingSound) {
    return null;
  }

  async function act(fn: () => unknown) {
    try {
      await fn();
      setTick((t) => t + 1);
    } catch (error) {
      console.error("Menu bar action failed:", error);
      await showHUD(`Rain Sounds: ${errorMessage(error)}`);
      setTick((t) => t + 1);
    }
  }

  const quickSwitchIds = [RAIN_SOUND_ID, FIRE_SOUND_ID, ...favorites];

  return (
    <MenuBarExtra
      icon={{ source: "menubar-icon.png", tintColor: Color.PrimaryText }}
      tooltip={`Rain Sounds — ${playingSound.label} (${percent(state.volume)})`}
    >
      <MenuBarExtra.Item
        title={playingSound.label}
        subtitle={`Playing · ${percent(state.volume)}`}
        icon={{ source: getSoundIcon(playingSound.id).source, tintColor: Color.Green }}
      />

      <MenuBarExtra.Section title="Volume">
        <MenuBarExtra.Item
          title="Increase Volume (+10%)"
          icon={Icon.SpeakerUp}
          onAction={() => act(() => adjustVolume(0.1))}
        />
        <MenuBarExtra.Item
          title="Decrease Volume (-10%)"
          icon={Icon.SpeakerDown}
          onAction={() => act(() => adjustVolume(-0.1))}
        />
        <MenuBarExtra.Submenu title={`Set Volume · ${percent(state.volume)}`} icon={Icon.SpeakerOn}>
          {VOLUMES.map((v) => (
            <MenuBarExtra.Item
              key={v}
              title={percent(v)}
              icon={v === state.volume ? { source: Icon.CheckCircle, tintColor: Color.Green } : Icon.Circle}
              onAction={() => act(() => setVolume(v))}
            />
          ))}
        </MenuBarExtra.Submenu>
      </MenuBarExtra.Section>

      <MenuBarExtra.Section title="Switch Sound">
        {quickSwitchIds.map((id) => {
          const sound = findSound(id);
          if (!sound) return null;
          const active = state.playingId === id;
          return (
            <MenuBarExtra.Item
              key={id}
              title={sound.label}
              icon={active ? { source: Icon.Checkmark, tintColor: Color.Green } : getSoundIcon(id)}
              onAction={() => act(() => toggleSound(id))}
            />
          );
        })}
      </MenuBarExtra.Section>

      <MenuBarExtra.Section>
        <MenuBarExtra.Item
          title="Select Sound…"
          icon={Icon.Music}
          shortcut={Keyboard.Shortcut.Common.Open}
          onAction={() => open("select-sound")}
        />
        <MenuBarExtra.Item title="Set Volume…" icon={Icon.SpeakerHigh} onAction={() => open("set-volume")} />
        <MenuBarExtra.Item
          title="Stop Sounds"
          icon={Icon.Stop}
          shortcut={Keyboard.Shortcut.Common.RemoveAll}
          onAction={() => act(stopSound)}
        />
      </MenuBarExtra.Section>
    </MenuBarExtra>
  );
}
