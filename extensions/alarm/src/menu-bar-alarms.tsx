import {
  Color,
  showHUD,
  Icon,
  Keyboard,
  MenuBarExtra as Menu,
  openExtensionPreferences,
} from "@raycast/api";
import { showPlatformAlarmHUD } from "./backend/hud";
import { useAlarms } from "./lib/use-alarms";
import {
  alarmTime,
  formatMenuBarTitle,
  formatMissed,
  formatNext,
  formatHudSuccess,
} from "./core/formatters";
import {
  dismissAlarm,
  scheduled,
  skipNextOccurrence,
  snoozeAlarm,
  toggleAlarm,
} from "./core/state-machine";
import {
  changeAlarm,
  mutate,
  openManage,
  preferences,
  quickAdd,
} from "./lib/preferences";
export default function Command() {
  const { rows, refresh, isLoading, error } = useAlarms(showPlatformAlarmHUD);
  const s = preferences();
  const next = scheduled(rows).slice(0, 5);
  const ringing = rows.filter((a) => a.status === "ringing");
  const missed = rows.filter((a) => a.lastMissedAt);
  const n = s.defaultSnoozeMinutes;
  if (
    !isLoading &&
    !error &&
    !next.length &&
    !ringing.length &&
    !missed.length &&
    s.hideMenuBarWhenEmpty
  )
    return null;
  const click = (fn: () => unknown) => async () => {
    try {
      refresh();
      await fn();
    } catch (e) {
      await showHUD(e instanceof Error ? e.message : String(e));
    } finally {
      refresh();
    }
  };
  return (
    <Menu
      isLoading={isLoading}
      icon={
        ringing.length
          ? { source: Icon.Bell, tintColor: Color.Red }
          : Icon.Alarm
      }
      title={formatMenuBarTitle(
        ringing[0] ?? next[0],
        s.menuBarDisplayMode,
        new Date(),
        ringing.length,
      )}
    >
      {error && (
        <Menu.Item
          title="Retry Loading Alarms"
          icon={Icon.ArrowClockwise}
          onAction={refresh}
        />
      )}
      {ringing.length === 1 && (
        <Menu.Section
          key={ringing[0].id}
          title={"Ringing — " + (ringing[0].title || alarmTime(ringing[0]))}
        >
          <Menu.Item
            icon={Icon.BellDisabled}
            title="Dismiss"
            shortcut={{
              macOS: { modifiers: ["cmd"], key: "d" },
              Windows: { modifiers: ["ctrl"], key: "d" },
            }}
            onAction={click(() => changeAlarm(ringing[0], dismissAlarm))}
          />
          {[n, 2 * n].map((m) => (
            <Menu.Item
              key={m}
              icon={Icon.Clock}
              title={"Snooze " + m + " min"}
              shortcut={
                m === n
                  ? {
                      macOS: { modifiers: ["cmd"], key: "s" },
                      Windows: { modifiers: ["ctrl"], key: "s" },
                    }
                  : undefined
              }
              onAction={click(() =>
                changeAlarm(ringing[0], (x) => snoozeAlarm(x, m)),
              )}
            />
          ))}
        </Menu.Section>
      )}
      {ringing.length > 1 && (
        <Menu.Section title={`Ringing (${ringing.length})`}>
          {ringing.map((a, i) => {
            const label = alarmTime(a) + (a.title ? "  " + a.title : "");
            const duplicate = ringing.some(
              (other, j) =>
                j !== i &&
                alarmTime(other) + (other.title ? "  " + other.title : "") ===
                  label,
            );
            return (
              <Menu.Submenu
                key={a.id}
                icon={{ source: Icon.Bell, tintColor: Color.Red }}
                title={duplicate ? `${label} (${i + 1})` : label}
              >
                <Menu.Item
                  icon={Icon.BellDisabled}
                  title="Dismiss"
                  onAction={click(() => changeAlarm(a, dismissAlarm))}
                />
                {[n, 2 * n].map((m) => (
                  <Menu.Item
                    key={m}
                    icon={Icon.Clock}
                    title={"Snooze " + m + " min"}
                    onAction={click(() =>
                      changeAlarm(a, (x) => snoozeAlarm(x, m)),
                    )}
                  />
                ))}
              </Menu.Submenu>
            );
          })}
        </Menu.Section>
      )}
      {!!missed.length && (
        <Menu.Section title="Missed">
          {missed.map((a) => (
            <Menu.Item
              key={a.id}
              title={formatMissed(a)}
              icon={{ source: Icon.Bell, tintColor: Color.Orange }}
              onAction={click(() => openManage({ edit: a.id }))}
            />
          ))}
          <Menu.Item
            icon={Icon.Check}
            title="Clear All"
            onAction={click(() =>
              mutate((all) =>
                all.map((a) =>
                  missed.some(
                    (m) => m.id === a.id && m.lastMissedAt === a.lastMissedAt,
                  )
                    ? {
                        ...a,
                        lastMissedAt: null,
                        status: a.status === "missed" ? "disabled" : a.status,
                      }
                    : a,
                ),
              ),
            )}
          />
        </Menu.Section>
      )}
      {!!next.length && (
        <Menu.Section title="Next">
          {next.map((a) => (
            <Menu.Submenu icon={Icon.Alarm} key={a.id} title={formatNext(a)}>
              {a.recurrence.kind !== "none" && (
                <Menu.Item
                  icon={Icon.Forward}
                  title="Skip Next"
                  onAction={click(() => changeAlarm(a, skipNextOccurrence))}
                />
              )}
              <Menu.Item
                icon={Icon.Switch}
                title="Turn Off"
                onAction={click(() => changeAlarm(a, toggleAlarm))}
              />
              <Menu.Item
                icon={Icon.Pencil}
                title="Edit…"
                onAction={click(() => openManage({ edit: a.id }))}
              />
            </Menu.Submenu>
          ))}
        </Menu.Section>
      )}
      <Menu.Section>
        <Menu.Submenu icon={Icon.Alarm} title="Quick Alarm">
          {[5, 15, 30, 60].map((m) => (
            <Menu.Item
              key={m}
              icon={Icon.Clock}
              title={m === 60 ? "1 hour" : m + " min"}
              onAction={click(async () =>
                showHUD(formatHudSuccess(await quickAdd(m + "m"))),
              )}
            />
          ))}
        </Menu.Submenu>
        <Menu.Item
          icon={Icon.Plus}
          title="New Alarm…"
          shortcut={Keyboard.Shortcut.Common.New}
          onAction={click(() => openManage({ newAlarm: true }))}
        />
        <Menu.Item
          icon={Icon.AppWindowList}
          title="Open Manage Alarms"
          shortcut={Keyboard.Shortcut.Common.Open}
          onAction={click(() => openManage())}
        />
        <Menu.Item
          icon={Icon.Gear}
          title="Preferences…"
          shortcut={{
            macOS: { modifiers: ["cmd", "shift"], key: "," },
            Windows: { modifiers: ["ctrl", "shift"], key: "," },
          }}
          onAction={click(openExtensionPreferences)}
        />
      </Menu.Section>
    </Menu>
  );
}
