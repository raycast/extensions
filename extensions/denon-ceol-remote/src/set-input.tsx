import { showFailureToast, usePromise } from "@raycast/utils";
import { hasHost, ReceiverSetup } from "./lib/setup";
import { finishCommand } from "./lib/feedback";
import { refreshMenu } from "./lib/menu-refresh";
import {
  Action,
  ActionPanel,
  Color,
  Icon,
  List,
  showToast,
  Toast,
  useNavigation,
} from "@raycast/api";
import { useState } from "react";
import { sendCommand, sendCommands } from "./lib/denon";
import {
  DENON_COMMANDS,
  DENON_INPUT_OPTIONS,
  DenonInput,
  formatInputCommand,
  inputLabel,
} from "./lib/format";
import {
  getFavoriteInputs,
  setFavoriteInputs,
  toggleFavoriteInput,
} from "./lib/input-favorites";
import { getControlPreferences } from "./lib/preferences";

const icons: Record<DenonInput, Icon> = {
  IRADIO: Icon.Livestream,
  SERVER: Icon.HardDrive,
  SPOTIFY: Icon.Music,
  IPOD: Icon.Mobile,
  USB: Icon.HardDrive,
  AUXB: Icon.Plug,
  AUXD: Icon.Waveform,
  PORTABLE_IN: Icon.Headphones,
  CD: Icon.Music,
  FM: Icon.FullSignal,
  AM: Icon.FullSignal,
  DAB: Icon.Livestream,
};

const groups: Record<string, DenonInput[]> = {
  Network: ["IRADIO", "SERVER", "SPOTIFY"],
  "Connected Devices": ["IPOD", "USB", "AUXB", "AUXD", "PORTABLE_IN"],
  "RCD-N8 Only": ["CD", "FM", "AM", "DAB"],
};

async function readInput() {
  const [reply] = await sendCommands(await getControlPreferences(), [
    DENON_COMMANDS.queryInput,
  ]);
  return reply.slice(2).trim().toUpperCase();
}

export default function Command() {
  if (!hasHost()) return <ReceiverSetup />;
  return <InputPicker />;
}

interface PickerProps {
  current?: string;
  onSwitch?: () => Promise<void>;
  onFavorites?: (values: DenonInput[]) => void;
}

export function InputPicker({ current, onSwitch, onFavorites }: PickerProps) {
  const { pop } = useNavigation();
  const [sending, setSending] = useState(false);
  const saved = usePromise(getFavoriteInputs, [], {
    failureToastOptions: { title: "Could not load favorites" },
  });
  const input = usePromise(readInput, [], {
    execute: current === undefined,
    failureToastOptions: { title: "Could not read the current input" },
  });
  const favorites = saved.data ?? [];
  const active = current ?? input.data;
  const loading = sending || saved.isLoading || input.isLoading;

  async function select(value: DenonInput) {
    setSending(true);
    try {
      await sendCommand(
        await getControlPreferences(),
        formatInputCommand(value),
      );
      if (onSwitch) {
        pop();
        await onSwitch();
        await refreshMenu();
        return;
      }
      const actual = await input.revalidate();
      await refreshMenu();
      if (typeof actual !== "string") return; // The hook already reported a read failure.
      if (actual !== value)
        await showToast(
          Toast.Style.Failure,
          "Input change unconfirmed",
          "Check the receiver before trying again.",
        );
      else await finishCommand(`Input · ${inputLabel(actual)}`);
    } catch (error) {
      await showFailureToast(error, { title: "Could not switch input" });
    } finally {
      setSending(false);
    }
  }

  async function toggle(value: DenonInput) {
    const next = toggleFavoriteInput(favorites, value);
    setSending(true);
    try {
      await setFavoriteInputs(next);
      await saved.revalidate();
      onFavorites?.(next);
    } catch (error) {
      await showFailureToast(error, { title: "Could not save favorites" });
    } finally {
      setSending(false);
    }
  }

  return (
    <List
      isLoading={loading}
      searchBarPlaceholder="Search inputs · ⌘F to add or remove a favorite"
    >
      {Object.entries(groups).map(([title, values]) => (
        <List.Section key={title} title={title}>
          {DENON_INPUT_OPTIONS.filter((input) =>
            values.includes(input.value),
          ).map(({ value, label }) => {
            const favorite = favorites.includes(value);
            const accessories: List.Item.Accessory[] = [];
            if (favorite)
              accessories.push({
                icon: { source: Icon.Star, tintColor: Color.Yellow },
                tooltip: "Favorite",
              });
            if (active === value)
              accessories.push({
                tag: { value: "Current", color: Color.Green },
              });
            return (
              <List.Item
                key={value}
                title={label}
                icon={icons[value]}
                subtitle={
                  value === "AM"
                    ? "Japan only"
                    : value === "AUXB"
                      ? "Analog In 1 on RCD-N8"
                      : undefined
                }
                accessories={accessories}
                actions={
                  loading ? undefined : (
                    <ActionPanel>
                      <Action
                        title="Set Input"
                        icon={Icon.Switch}
                        onAction={() => select(value)}
                      />
                      {saved.error ? (
                        <Action
                          title="Retry Loading Favorites"
                          icon={Icon.ArrowClockwise}
                          onAction={() => void saved.revalidate()}
                        />
                      ) : (
                        <Action
                          title={
                            favorite
                              ? "Remove from Favorites"
                              : "Add to Favorites"
                          }
                          icon={favorite ? Icon.StarDisabled : Icon.Star}
                          shortcut={{ modifiers: ["cmd"], key: "f" }}
                          onAction={() => toggle(value)}
                        />
                      )}
                    </ActionPanel>
                  )
                }
              />
            );
          })}
        </List.Section>
      ))}
    </List>
  );
}
