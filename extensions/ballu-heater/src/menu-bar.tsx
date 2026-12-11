import { showError } from "@chrismessina/raycast-kit/toast";
import { logger } from "@chrismessina/raycast-logger";
import { useRef, useState } from "react";
import { Clipboard, Color, environment, Icon, MenuBarExtra, openExtensionPreferences, showHUD } from "@raycast/api";
import { useCachedPromise } from "@raycast/utils";
import { loadConfig, openHeater, watchStateAfterModeChange } from "./lib/config";
import type { HeaterState, Level, Mode, RoomSize, Timer } from "./lib/dps";
import { LEVEL_LABEL, MODE_LABEL, TIMER_LABEL } from "./lib/dps";
import { HEATER_ERROR_MESSAGE, HeaterError } from "./lib/errors";
import type { Heater, OpResult } from "./lib/heater";
import { levelNote } from "./lib/level-watch";
import { errorCode } from "./lib/log";
import { CAP, convert, formatTemp, isOverCap, nextTarget } from "./lib/temperature";

const log = logger.child("[menu-bar]");

const ROOM_SIZE_LABEL: Record<RoomSize, string> = {
  Small: "Small",
  Medium: "Medium",
  Large: "Large",
  ExtraLarge: "Extra Large",
};

function statusLine(state: HeaterState): string {
  if (!state.power) return "Off";
  return state.heating ? `Heating · ${state.watts} W` : "Standby";
}

function timerTitle(state: HeaterState): string {
  if (state.timer === "cancel") return "Timer: Off";
  const m = state.timerLeftMinutes;
  const left = m >= 60 ? `${Math.floor(m / 60)} h ${m % 60} min` : `${m} min`;
  return `Timer: ${left} left`;
}

export default function Command() {
  const [busy, setBusy] = useState(false);
  const inFlight = useRef(false);
  // The hook first renders data persisted by an earlier launch. Until this launch has read the heater itself, that
  // data is shown only as the title, never as state or actions.
  const [verified, setVerified] = useState(false);
  const { data, error, isLoading, revalidate } = useCachedPromise(
    () =>
      openHeater(async (h) => {
        log.debug("Refreshing heater state", { launchType: environment.launchType });
        const state = await h.getState();
        return {
          state,
          unit: h.displayUnit(state),
          preventOverheating: loadConfig().settings.preventOverheating,
        };
      }),
    [],
    {
      onData: () => {
        log.debug("Heater state read");
        setVerified(true);
      },
      onError: (e) => {
        log.error("Couldn't read the heater", { code: errorCode(e), launchType: environment.launchType });
      },
    },
  );

  async function act(op: (h: Heater) => Promise<OpResult>, options: { watchLevel?: boolean } = {}) {
    if (inFlight.current) return;
    inFlight.current = true;
    setBusy(true);
    log.debug("Menu action started", { watchLevel: options.watchLevel ?? false });
    try {
      // Report the write's outcome as soon as it settles, without waiting for the refetch below.
      const result = await openHeater(op);
      log.debug("Menu action succeeded", { notes: result.notes });
      if (result.notes.length > 0) await showHUD(result.notes.join(" · "));
      if (options.watchLevel) {
        // Still busy, so Raycast keeps the command loaded while the heater settles on its power level.
        const { state: latest } = await watchStateAfterModeChange(result.state);
        if (latest && latest.level !== result.state.level) await showHUD(levelNote(latest));
      }
    } catch (e) {
      log.error("Menu action failed", { code: errorCode(e) });
      await showError(e, {
        title: "Couldn't Update Heater",
        message: e instanceof HeaterError ? e.message : HEATER_ERROR_MESSAGE.unreachable,
      });
    } finally {
      inFlight.current = false;
      setBusy(false);
    }
    // The hook's isLoading covers the refetch.
    void revalidate();
  }

  const loading = isLoading || busy;

  if (error) {
    const message = error instanceof HeaterError ? error.message : HEATER_ERROR_MESSAGE.unreachable;
    return (
      <MenuBarExtra isLoading={loading} title="—" tooltip="Ballu Heater">
        <MenuBarExtra.Item title="Can't reach the heater" subtitle={message} />
        <MenuBarExtra.Item title="Copy Error" icon={Icon.CopyClipboard} onAction={() => Clipboard.copy(message)} />
        <MenuBarExtra.Item title="Open Preferences" onAction={openExtensionPreferences} />
      </MenuBarExtra>
    );
  }

  if (!data) {
    return <MenuBarExtra isLoading={loading} tooltip="Ballu Heater" icon={Icon.Temperature} />;
  }

  const { state, unit, preventOverheating } = data;
  const room = convert(state.room, state.unit, unit);

  if (!verified) {
    return (
      <MenuBarExtra
        isLoading={loading}
        icon={{ source: Icon.Temperature, tintColor: Color.SecondaryText }}
        title={formatTemp(room, unit)}
        tooltip="Ballu Heater"
      >
        <MenuBarExtra.Item title="Refreshing…" />
      </MenuBarExtra>
    );
  }

  const target = convert(state.target, state.unit, unit);
  // The display value of the setting each step writes, so the label matches the write.
  const stepLabel = (direction: 1 | -1) =>
    formatTemp(convert(nextTarget(state.target, state.unit, unit, direction), state.unit, unit), unit);
  // Cap checks use the heater's own unit; only the labels are converted.
  const cap = convert(CAP[state.unit], state.unit, unit);
  const overCap = preventOverheating && isOverCap(state);
  const atOrAboveCap = preventOverheating && state.target >= CAP[state.unit];
  const active = state.power && state.heating;

  return (
    <MenuBarExtra
      isLoading={loading}
      icon={{ source: Icon.Temperature, tintColor: active ? Color.Orange : Color.SecondaryText }}
      title={formatTemp(room, unit)}
      tooltip="Ballu Heater"
    >
      <MenuBarExtra.Section>
        <MenuBarExtra.Item title={statusLine(state)} />
      </MenuBarExtra.Section>

      <MenuBarExtra.Section>
        <MenuBarExtra.Item title={`Target: ${formatTemp(target, unit)}`} />
        {state.power && !atOrAboveCap && (
          <MenuBarExtra.Item title={`Raise to ${stepLabel(1)}`} onAction={() => act((h) => h.adjustTemperature(1))} />
        )}
        {state.power && !overCap && (
          <MenuBarExtra.Item title={`Lower to ${stepLabel(-1)}`} onAction={() => act((h) => h.adjustTemperature(-1))} />
        )}
      </MenuBarExtra.Section>

      {overCap && (
        <MenuBarExtra.Section>
          <MenuBarExtra.Item title={`Target is above ${formatTemp(cap, unit)}`} icon={Icon.Warning} />
          {state.power && (
            <MenuBarExtra.Item
              title={`Lower to ${formatTemp(cap, unit)}`}
              onAction={() => act((h) => h.lowerToCap())}
            />
          )}
        </MenuBarExtra.Section>
      )}

      <MenuBarExtra.Section>
        <MenuBarExtra.Submenu title="Mode">
          {(Object.keys(MODE_LABEL) as Mode[]).map((mode) => (
            <MenuBarExtra.Item
              key={mode}
              title={MODE_LABEL[mode]}
              icon={state.mode === mode ? Icon.Checkmark : undefined}
              onAction={() => act((h) => h.setMode(mode), { watchLevel: true })}
            />
          ))}
        </MenuBarExtra.Submenu>
        <MenuBarExtra.Submenu title="Power Level">
          {(Object.keys(LEVEL_LABEL) as Level[]).map((level) => (
            <MenuBarExtra.Item
              key={level}
              title={LEVEL_LABEL[level]}
              icon={state.level === level ? Icon.Checkmark : undefined}
              onAction={() => act((h) => h.setLevel(level))}
            />
          ))}
        </MenuBarExtra.Submenu>
      </MenuBarExtra.Section>

      <MenuBarExtra.Section>
        <MenuBarExtra.Submenu title={timerTitle(state)}>
          {(Object.keys(TIMER_LABEL) as Timer[]).map((timer) => (
            <MenuBarExtra.Item
              key={timer}
              title={TIMER_LABEL[timer]}
              icon={state.timer === timer ? Icon.Checkmark : undefined}
              onAction={() => act((h) => h.setTimer(timer))}
            />
          ))}
        </MenuBarExtra.Submenu>
      </MenuBarExtra.Section>

      <MenuBarExtra.Section>
        <MenuBarExtra.Item
          title={`Child Lock: ${state.lock ? "On" : "Off"}`}
          onAction={() => act((h) => h.setLock(!state.lock))}
        />
        <MenuBarExtra.Item
          title={state.power ? "Turn Heater Off" : "Turn Heater On"}
          onAction={() => act((h) => h.setPower(!state.power))}
        />
      </MenuBarExtra.Section>

      <MenuBarExtra.Section>
        <MenuBarExtra.Submenu title="Settings">
          <MenuBarExtra.Item
            title={`Display Light: ${state.displayLight ? "On" : "Off"}`}
            onAction={() => act((h) => h.setDisplayLight(!state.displayLight))}
          />
          <MenuBarExtra.Item
            title={`Mute: ${state.mute ? "On" : "Off"}`}
            onAction={() => act((h) => h.setMute(!state.mute))}
          />
          <MenuBarExtra.Submenu title="Room Size">
            {(Object.keys(ROOM_SIZE_LABEL) as RoomSize[]).map((size) => (
              <MenuBarExtra.Item
                key={size}
                title={ROOM_SIZE_LABEL[size]}
                icon={state.roomSize === size ? Icon.Checkmark : undefined}
                onAction={() => act((h) => h.setRoomSize(size))}
              />
            ))}
          </MenuBarExtra.Submenu>
        </MenuBarExtra.Submenu>
      </MenuBarExtra.Section>
    </MenuBarExtra>
  );
}
