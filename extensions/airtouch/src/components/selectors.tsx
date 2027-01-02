import {
  Action,
  ActionPanel,
  Color,
  Icon,
  List,
  closeMainWindow,
  openExtensionPreferences,
  useNavigation,
  Keyboard,
} from "@raycast/api";
import type { ReactNode } from "react";
import {
  setAirConditioner,
  type AcSetMode,
  type AcState,
  type FanSpeed,
} from "@oscartbeaumont/airtouch";
import { runControlAction, toError } from "../lib/actions";
import { getConfig, getDefaultAcId } from "../lib/config";
import {
  acIcon,
  acSubtitle,
  formatFanSpeed,
  formatMode,
  modeDescription,
  modeIcon,
} from "../lib/format";
import { useAirTouchState } from "../lib/state";
import { StateErrorView } from "./feedback";

function actionPanelExtras(revalidate: () => void) {
  return (
    <ActionPanel.Section>
      <Action
        title="Refresh"
        icon={Icon.ArrowClockwise}
        onAction={revalidate}
        shortcut={Keyboard.Shortcut.Common.Refresh}
      />
      <Action
        title="Open Extension Preferences"
        icon={Icon.Gear}
        onAction={openExtensionPreferences}
      />
    </ActionPanel.Section>
  );
}

interface ModeListProps {
  acId?: number;
  onDone?: () => void;
  closeOnSuccess?: boolean;
  standalone?: boolean;
}

export function ModeList({
  acId,
  onDone,
  closeOnSuccess = false,
  standalone = false,
}: ModeListProps) {
  const { data, isLoading, error, revalidate } = useAirTouchState();
  const { pop } = useNavigation();

  if (error && !data)
    return <StateErrorView error={error} onRetry={revalidate} />;

  const acs = data?.acs ?? [];
  let ac: AcState | undefined;
  if (acId !== undefined) {
    ac = acs.find((candidate) => candidate.id === acId);
  } else {
    try {
      const defaultAcId = getDefaultAcId();
      ac = acs.find((candidate) => candidate.id === defaultAcId);
    } catch (error) {
      return <StateErrorView error={toError(error)} onRetry={revalidate} />;
    }
    if (!ac && data && !isLoading && acs.length > 0) {
      return (
        <StateErrorView
          error={
            new Error("The configured AC unit was not reported by the console.")
          }
          onRetry={revalidate}
        />
      );
    }
  }

  const applyMode = async (mode: AcSetMode) => {
    if (!ac) return;
    const result = await runControlAction(
      `Setting mode to ${formatMode(mode)}…`,
      () => setAirConditioner(getConfig, { acId: ac.id, mode }),
      (outcome) =>
        `${outcome.ac.name} mode set to ${formatMode(outcome.ac.mode)}`,
    );
    if (!result) return;
    await revalidate();
    onDone?.();
    if (result.verified) {
      if (closeOnSuccess) await closeMainWindow();
      else pop();
    }
  };

  const currentMatches = (mode: AcSetMode) =>
    ac !== undefined &&
    (ac.mode === mode ||
      (mode === "auto" &&
        (ac.mode === "auto_heat" || ac.mode === "auto_cool")));

  return (
    <List
      isLoading={isLoading}
      navigationTitle={
        standalone ? undefined : ac ? `Mode — ${ac.name}` : "Set Mode"
      }
      searchBarPlaceholder="Filter modes"
    >
      {ac && ac.capabilitiesKnown && ac.supportedModes.length > 0 ? (
        ac.supportedModes.map((mode) => (
          <List.Item
            key={mode}
            title={formatMode(mode)}
            subtitle={modeDescription(mode)}
            icon={modeIcon(mode)}
            accessories={
              currentMatches(mode) ? [{ text: "Current" }] : undefined
            }
            actions={
              <ActionPanel>
                <Action
                  title={`Set Mode to ${formatMode(mode)}`}
                  icon={modeIcon(mode)}
                  onAction={() => applyMode(mode)}
                />
                {actionPanelExtras(revalidate)}
              </ActionPanel>
            }
          />
        ))
      ) : (
        <List.EmptyView
          icon={Icon.Warning}
          title="Modes unavailable"
          description={
            isLoading
              ? "Checking the console's capabilities…"
              : "The console did not report supported modes for this AC unit."
          }
          actions={
            <ActionPanel>
              <Action
                title="Refresh"
                icon={Icon.ArrowClockwise}
                onAction={revalidate}
              />
              <Action
                title="Open Extension Preferences"
                icon={Icon.Gear}
                onAction={openExtensionPreferences}
              />
            </ActionPanel>
          }
        />
      )}
    </List>
  );
}

interface FanSpeedListProps {
  acId?: number;
  onDone?: () => void;
  closeOnSuccess?: boolean;
  standalone?: boolean;
}

export function FanSpeedList({
  acId,
  onDone,
  closeOnSuccess = false,
  standalone = false,
}: FanSpeedListProps) {
  const { data, isLoading, error, revalidate } = useAirTouchState();
  const { pop } = useNavigation();

  if (error && !data)
    return <StateErrorView error={error} onRetry={revalidate} />;

  const acs = data?.acs ?? [];
  let ac: AcState | undefined;
  if (acId !== undefined) {
    ac = acs.find((candidate) => candidate.id === acId);
  } else {
    try {
      const defaultAcId = getDefaultAcId();
      ac = acs.find((candidate) => candidate.id === defaultAcId);
    } catch (error) {
      return <StateErrorView error={toError(error)} onRetry={revalidate} />;
    }
    if (!ac && data && !isLoading && acs.length > 0) {
      return (
        <StateErrorView
          error={
            new Error("The configured AC unit was not reported by the console.")
          }
          onRetry={revalidate}
        />
      );
    }
  }

  const applyFanSpeed = async (fanSpeed: FanSpeed) => {
    if (!ac) return;
    const result = await runControlAction(
      `Setting fan speed to ${formatFanSpeed(fanSpeed)}…`,
      () => setAirConditioner(getConfig, { acId: ac.id, fanSpeed }),
      (outcome) =>
        `${outcome.ac.name} fan set to ${formatFanSpeed(outcome.ac.fanSpeed)}`,
    );
    if (!result) return;
    await revalidate();
    onDone?.();
    if (result.verified) {
      if (closeOnSuccess) await closeMainWindow();
      else pop();
    }
  };

  return (
    <List
      isLoading={isLoading}
      navigationTitle={
        standalone ? undefined : ac ? `Fan Speed — ${ac.name}` : "Set Fan Speed"
      }
      searchBarPlaceholder="Filter fan speeds"
    >
      {ac && ac.capabilitiesKnown && ac.supportedFanSpeeds.length > 0 ? (
        ac.supportedFanSpeeds.map((fanSpeed) => (
          <List.Item
            key={fanSpeed}
            title={formatFanSpeed(fanSpeed)}
            icon={
              ac.fanSpeed === fanSpeed
                ? { source: Icon.CheckCircle, tintColor: Color.Green }
                : Icon.Wind
            }
            accessories={
              ac.fanSpeed === fanSpeed ? [{ text: "Current" }] : undefined
            }
            actions={
              <ActionPanel>
                <Action
                  title={`Set Fan Speed to ${formatFanSpeed(fanSpeed)}`}
                  icon={Icon.Wind}
                  onAction={() => applyFanSpeed(fanSpeed)}
                />
                {actionPanelExtras(revalidate)}
              </ActionPanel>
            }
          />
        ))
      ) : (
        <List.EmptyView
          icon={Icon.Warning}
          title="Fan speeds unavailable"
          description={
            isLoading
              ? "Checking the console's capabilities…"
              : "The console did not report supported fan speeds for this AC unit."
          }
          actions={
            <ActionPanel>
              <Action
                title="Refresh"
                icon={Icon.ArrowClockwise}
                onAction={revalidate}
              />
              <Action
                title="Open Extension Preferences"
                icon={Icon.Gear}
                onAction={openExtensionPreferences}
              />
            </ActionPanel>
          }
        />
      )}
    </List>
  );
}

interface AcChooserProps {
  description: string;
  renderTarget: (acId: number, onDone: () => void) => ReactNode;
}

export function AcChooser({ description, renderTarget }: AcChooserProps) {
  const { data, isLoading, error, revalidate } = useAirTouchState();
  if (error && !data)
    return <StateErrorView error={error} onRetry={revalidate} />;
  const acs = data?.acs ?? [];
  return (
    <List isLoading={isLoading} searchBarPlaceholder="Filter AC units">
      {acs.map((ac) => (
        <List.Item
          key={ac.id}
          title={ac.name}
          subtitle={acSubtitle(ac)}
          icon={acIcon(ac)}
          actions={
            <ActionPanel>
              <Action.Push
                title={description}
                icon={Icon.ChevronRight}
                target={renderTarget(ac.id, revalidate)}
              />
              {actionPanelExtras(revalidate)}
            </ActionPanel>
          }
        />
      ))}
      {!isLoading && acs.length === 0 ? (
        <List.EmptyView
          icon={Icon.Warning}
          title="No AC units"
          description="The console reported no AC units."
          actions={
            <ActionPanel>
              <Action
                title="Refresh"
                icon={Icon.ArrowClockwise}
                onAction={revalidate}
              />
            </ActionPanel>
          }
        />
      ) : null}
    </List>
  );
}

export function ModeCommand() {
  const { data, isLoading, error, revalidate } = useAirTouchState();
  if (error && !data)
    return <StateErrorView error={error} onRetry={revalidate} />;
  const acs = data?.acs ?? [];
  if (isLoading && !data) return <List isLoading={true} />;
  if (acs.length === 1) {
    return (
      <ModeList
        acId={acs[0]!.id}
        onDone={revalidate}
        closeOnSuccess={true}
        standalone={true}
      />
    );
  }
  return (
    <AcChooser
      description="Choose Mode"
      renderTarget={(acId, onDone) => (
        <ModeList acId={acId} onDone={onDone} closeOnSuccess={true} />
      )}
    />
  );
}

export function FanSpeedCommand() {
  const { data, isLoading, error, revalidate } = useAirTouchState();
  if (error && !data)
    return <StateErrorView error={error} onRetry={revalidate} />;
  const acs = data?.acs ?? [];
  if (isLoading && !data) return <List isLoading={true} />;
  if (acs.length === 1) {
    return (
      <FanSpeedList
        acId={acs[0]!.id}
        onDone={revalidate}
        closeOnSuccess={true}
        standalone={true}
      />
    );
  }
  return (
    <AcChooser
      description="Choose Fan Speed"
      renderTarget={(acId, onDone) => (
        <FanSpeedList acId={acId} onDone={onDone} closeOnSuccess={true} />
      )}
    />
  );
}
