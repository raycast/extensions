import {
  Action,
  ActionPanel,
  getPreferenceValues,
  Icon,
  List,
  showToast,
  Toast,
} from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { useRef, useState } from "react";
import { listInputDevices } from "./lib/audio-devices";
import { readSettings, writeSettings } from "./lib/settings";
import { restartHandy } from "./lib/restart-handy";

/** Value stored in `selected_microphone` for "follow the system default". */
const SYSTEM_DEFAULT = null;

interface SettingsState {
  current: string | null;
  error?: Error;
}

function loadCurrentMicrophone(): SettingsState {
  try {
    return { current: readSettings().selected_microphone ?? SYSTEM_DEFAULT };
  } catch (err) {
    return {
      current: SYSTEM_DEFAULT,
      error: err instanceof Error ? err : new Error(String(err)),
    };
  }
}

export default function SelectMicrophone() {
  const {
    data: devices = [],
    isLoading,
    error: devicesError,
    revalidate,
  } = usePromise(listInputDevices);
  const [settings, setSettings] = useState<SettingsState>(
    loadCurrentMicrophone,
  );
  const current = settings.current;
  const setCurrent = (name: string | null) => setSettings({ current: name });
  const switching = useRef(false);

  async function handleSelect(name: string | null) {
    if (switching.current) {
      await showToast({
        style: Toast.Style.Failure,
        title: "Still switching microphone…",
      });
      return;
    }
    if (name === current) {
      await showToast({
        style: Toast.Style.Success,
        title: `${name ?? "System Default"} is already selected`,
      });
      return;
    }
    const { handyBinaryPath } = getPreferenceValues<Preferences>();
    switching.current = true;
    try {
      const toast = await showToast({
        style: Toast.Style.Animated,
        title: "Switching microphone…",
      });
      await restartHandy(
        () => writeSettings({ selected_microphone: name }),
        handyBinaryPath,
        toast,
        () => setCurrent(name),
      );
      if (toast.style === Toast.Style.Success) {
        toast.title = `Microphone set to ${name ?? "System Default"}`;
      }
    } finally {
      switching.current = false;
    }
  }

  const items: { name: string | null; title: string; subtitle?: string }[] = [
    {
      name: SYSTEM_DEFAULT,
      title: "System Default",
      subtitle: devices.find((d) => d.isSystemDefault)?.name,
    },
    ...devices.map((d) => ({ name: d.name, title: d.name })),
  ];

  const loadError = settings.error ?? devicesError;
  if (loadError && !isLoading) {
    return (
      <List>
        <List.EmptyView
          icon={Icon.ExclamationMark}
          title={
            settings.error
              ? "Couldn't read Handy settings"
              : "Couldn't list microphones"
          }
          description={loadError.message}
          actions={
            <ActionPanel>
              <Action
                title="Retry"
                icon={Icon.ArrowClockwise}
                onAction={() => {
                  setSettings(loadCurrentMicrophone());
                  revalidate();
                }}
              />
            </ActionPanel>
          }
        />
      </List>
    );
  }

  return (
    <List isLoading={isLoading} searchBarPlaceholder="Search microphones...">
      {items.map((item) => (
        <List.Item
          key={item.name ?? "__default__"}
          icon={Icon.Microphone}
          title={item.title}
          subtitle={item.subtitle}
          accessories={
            item.name === current
              ? [{ text: "Active", icon: Icon.Checkmark }]
              : []
          }
          actions={
            <ActionPanel>
              <Action
                title="Select Microphone"
                icon={Icon.Checkmark}
                onAction={() => void handleSelect(item.name)}
              />
            </ActionPanel>
          }
        />
      ))}
    </List>
  );
}
