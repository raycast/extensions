import { Color, Icon, MenuBarExtra, getPreferenceValues, openCommandPreferences, showHUD } from "@raycast/api";
import { showFailureToast, useCachedState } from "@raycast/utils";
import { useEffect, useState } from "react";
import { isLowPowerModeEnabled, toggleLowPowerMode } from "./power/powerManagement";

const disabledIcon = { source: Icon.BatteryDisabled, tintColor: Color.PrimaryText };
const enabledIcon = { source: Icon.BatteryCharging, tintColor: Color.Yellow };

enum MenuBarState {
  Loading,
  Enabled,
  Disabled,
  Unavailable,
}

const menuBarTooltips: Record<MenuBarState, string> = {
  [MenuBarState.Loading]: "Loading Low Power Mode",
  [MenuBarState.Enabled]: "Low Power Mode: On",
  [MenuBarState.Disabled]: "Low Power Mode: Off",
  [MenuBarState.Unavailable]: "Low Power Mode unavailable",
};

export default function LowPowerModeMenuBar({ launchContext }: { launchContext?: { isEnabled: boolean } }) {
  const { hideIconWhenDisabled } = getPreferenceValues<Preferences.LowpowerMenubar>();
  const [cachedEnabled, setCachedEnabled] = useCachedState<boolean>("low-power-mode-enabled");
  const [state, setState] = useState(MenuBarState.Loading);
  const launchStatus = launchContext?.isEnabled;

  useEffect(() => {
    let active = true;

    async function loadMode() {
      try {
        const modeEnabled = launchStatus ?? (await isLowPowerModeEnabled());
        if (active) {
          setCachedEnabled(modeEnabled);
          setState(modeEnabled ? MenuBarState.Enabled : MenuBarState.Disabled);
        }
      } catch {
        if (active) setState(MenuBarState.Unavailable);
      }
    }

    void loadMode();
    return () => {
      active = false;
    };
  }, [launchStatus, setCachedEnabled]);

  async function changeMode() {
    setState(MenuBarState.Loading);
    let newStatus: boolean;

    try {
      newStatus = await toggleLowPowerMode();
    } catch (error) {
      setState(state);
      await showFailureToast(error, { title: "Could not toggle Low Power Mode" });
      return;
    }

    setCachedEnabled(newStatus);
    setState(newStatus ? MenuBarState.Enabled : MenuBarState.Disabled);
    await showHUD(newStatus ? "Low Power Mode enabled" : "Low Power Mode disabled");
  }

  if (hideIconWhenDisabled && state === MenuBarState.Disabled) return null;

  const isLoading = state === MenuBarState.Loading;
  const isEnabled = state === MenuBarState.Enabled;
  const showEnabledIcon = isLoading ? cachedEnabled === true : isEnabled;
  const canToggle = isEnabled || state === MenuBarState.Disabled;

  return (
    <MenuBarExtra
      icon={showEnabledIcon ? enabledIcon : disabledIcon}
      tooltip={menuBarTooltips[state]}
      isLoading={isLoading}
    >
      {canToggle && (
        <MenuBarExtra.Section>
          <MenuBarExtra.Item title={isEnabled ? "Disable" : "Enable"} onAction={changeMode} />
        </MenuBarExtra.Section>
      )}
      <MenuBarExtra.Section>
        <MenuBarExtra.Item icon={Icon.Gear} title="Settings" onAction={openCommandPreferences} />
      </MenuBarExtra.Section>
    </MenuBarExtra>
  );
}
