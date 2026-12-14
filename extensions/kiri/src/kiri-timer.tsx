import {
  Color,
  Icon,
  launchCommand,
  LaunchType,
  MenuBarExtra,
  open,
  openExtensionPreferences,
  showHUD,
} from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { playableSounds } from "./lib/account";
import { KIRI_SITE, PROGRESS_URL } from "./lib/api";
import {
  defaultFocusMinutes,
  pause,
  pausedForCall,
  resume,
  startBreak,
  startFocus,
  SoundError,
  stopTimer,
  tick,
} from "./lib/engine";
import { withStateLock } from "./lib/lock";
import { dayKey } from "./lib/queue";
import {
  type Connection,
  getConnection,
  getHistory,
  getLastSound,
  getPendingBreak,
  getPendingConnect,
  getTimer,
  setPendingBreak,
} from "./lib/storage";
import {
  formatClock,
  formatMinutes,
  formatShort,
  type PendingBreak,
  remainingMs,
  type RunningTimer,
} from "./lib/timer";

/** Open another command from the menu bar. It can throw (e.g. the command is disabled); toasts don't work here. */
async function openCommand(name: string, title: string, context?: Record<string, unknown>): Promise<void> {
  try {
    await launchCommand({ name, type: LaunchType.UserInitiated, context });
  } catch {
    await showHUD(`Could not open ${title}`);
  }
}

/**
 * Run a menu bar action. Toasts throw in menu bar commands, so failures are shown as a HUD.
 * The view can be a few seconds old: actions name the timer they were shown for.
 */
async function act(failure: string, fn: () => Promise<void>): Promise<void> {
  try {
    await fn();
  } catch (error) {
    const detail = error instanceof Error && error.message ? `: ${error.message}` : "";
    await showHUD(`${failure}${detail}`);
  }
}

interface Snapshot {
  timer: RunningTimer | null;
  pendingBreak: PendingBreak | null;
  connection: Connection | null;
  connecting: boolean;
  today: { blocks: number; minutes: number };
  lastSound: string;
  callPaused: boolean;
}

async function load(): Promise<Snapshot> {
  await tick();
  const now = Date.now();
  const [timer, pendingBreak, connection, pendingConnect, history, lastSound] = await Promise.all([
    getTimer(),
    getPendingBreak(now),
    getConnection(),
    getPendingConnect(),
    getHistory(),
    getLastSound(),
  ]);
  const todayKey = dayKey(now);
  const todays = history.filter((h) => dayKey(h.endedAt) === todayKey);
  return {
    timer,
    pendingBreak,
    connection,
    connecting: pendingConnect !== null && pendingConnect.expiresAt > now,
    today: { blocks: todays.length, minutes: todays.reduce((s, h) => s + h.minutes, 0) },
    lastSound,
    callPaused: await pausedForCall(timer),
  };
}

const QUICK = [25, 50, 90];

const EMPTY: Snapshot = {
  timer: null,
  pendingBreak: null,
  connection: null,
  connecting: false,
  today: { blocks: 0, minutes: 0 },
  lastSound: "",
  callPaused: false,
};

export default function Command() {
  // Menu bar commands can't show toasts: on failure the menu shows the empty state.
  const { data, isLoading } = usePromise(load, [], { onError: () => undefined });
  const snap: Snapshot | null = data ?? (isLoading ? null : EMPTY);

  const now = Date.now();
  const t = snap?.timer ?? null;
  const left = t ? remainingMs(t, now) : 0;

  let title: string | undefined;
  let tooltip = "Kiri Timer";
  if (t) {
    title = t.pausedAt !== null ? `${formatShort(left)} ‖` : formatShort(left);
    tooltip = `${t.phase === "focus" ? "Focus block" : "Break"}: ${formatClock(left)} left`;
  }
  const icon = t?.phase === "break" ? { source: Icon.Mug } : { source: Icon.Leaf };

  // Quick starts reuse the last sound when this account can still play it.
  const sounds = playableSounds(snap?.connection?.me ?? null);
  const quickSound = snap && sounds.some((s) => s.key === snap.lastSound) ? snap.lastSound : "";
  const soundLabel = (key: string) => sounds.find((s) => s.key === key)?.label ?? key;

  const quickStart = async (minutes: number) => {
    try {
      await startFocus(minutes, "", quickSound);
      await showHUD(`Focus block started · ${formatMinutes(minutes)}`);
    } catch (error) {
      await showHUD(
        error instanceof SoundError
          ? `Focus block started without sound · ${formatMinutes(minutes)}`
          : "Could not start the block",
      );
    }
  };

  return (
    <MenuBarExtra isLoading={isLoading} icon={icon} title={title} tooltip={tooltip}>
      {t && (
        <MenuBarExtra.Section title={t.phase === "focus" ? "Focus Block" : "Break"}>
          <MenuBarExtra.Item
            title={`${formatClock(left)} left${t.pausedAt !== null ? (snap?.callPaused ? " · paused for a call" : " · paused") : ""}`}
            subtitle={`of ${formatMinutes(t.minutes)}`}
            icon={Icon.Clock}
          />
          {t.task && <MenuBarExtra.Item title={t.task} icon={Icon.Pencil} />}
          {t.sound && <MenuBarExtra.Item title={soundLabel(t.sound)} icon={Icon.SpeakerOn} />}
          {t.pausedAt === null ? (
            <MenuBarExtra.Item
              title="Pause"
              icon={Icon.Pause}
              onAction={() =>
                act("Could not pause", async () => {
                  if (!(await pause(t.id))) await showHUD("That timer is no longer running");
                })
              }
            />
          ) : (
            <MenuBarExtra.Item
              title="Resume"
              icon={Icon.Play}
              onAction={async () => {
                try {
                  if (!(await resume(t.id))) await showHUD("That timer is no longer paused");
                } catch (error) {
                  await showHUD(
                    error instanceof SoundError ? `Resumed without sound: ${error.message}` : "Could not resume",
                  );
                }
              }}
            />
          )}
          <MenuBarExtra.Item
            title={t.phase === "focus" ? "Stop Block" : "Skip Break"}
            icon={{ source: Icon.Stop, tintColor: Color.Red }}
            onAction={() =>
              act("Could not stop the timer", async () => {
                const stopped = await stopTimer(t.id);
                if (!stopped) await showHUD("That timer already ended");
                else await showHUD(t.phase === "focus" ? "Block stopped. It was not saved." : "Break skipped");
              })
            }
          />
        </MenuBarExtra.Section>
      )}

      {!t && snap?.pendingBreak && (
        <MenuBarExtra.Section title="Block Done">
          <MenuBarExtra.Item
            title={`Start ${formatMinutes(snap.pendingBreak.minutes)} Break`}
            icon={Icon.Mug}
            onAction={() =>
              act("Could not start the break", async () => {
                const minutes = snap.pendingBreak?.minutes ?? 5;
                await startBreak(minutes);
                await showHUD(`Break started · ${formatMinutes(minutes)}`);
              })
            }
          />
          <MenuBarExtra.Item
            title="Skip Break"
            icon={Icon.Forward}
            onAction={() => act("Could not skip the break", () => withStateLock(() => setPendingBreak(null)))}
          />
        </MenuBarExtra.Section>
      )}

      {!t && snap && (
        <MenuBarExtra.Section title="Start">
          {[...new Set([defaultFocusMinutes(), ...QUICK])]
            .sort((a, b) => a - b)
            .map((m) => (
              <MenuBarExtra.Item
                key={m}
                title={`${formatMinutes(m)} Focus Block`}
                subtitle={quickSound ? soundLabel(quickSound) : undefined}
                icon={Icon.Play}
                onAction={() => quickStart(m)}
              />
            ))}
          <MenuBarExtra.Item
            title="Start Focus Block…"
            icon={Icon.Pencil}
            onAction={() => openCommand("start-focus-block", "Start Focus Block")}
          />
        </MenuBarExtra.Section>
      )}

      {snap && (
        <MenuBarExtra.Section>
          <MenuBarExtra.Item
            title={`Today: ${snap.today.blocks} ${snap.today.blocks === 1 ? "block" : "blocks"}`}
            subtitle={snap.today.minutes ? formatMinutes(snap.today.minutes) : undefined}
            icon={Icon.BarChart}
            onAction={() => openCommand("focus-history", "Focus History")}
          />
          {snap.connection ? (
            <MenuBarExtra.Item
              title="Open Kiri Progress"
              subtitle={snap.connection.account.name || undefined}
              icon={Icon.Globe}
              onAction={() => open(PROGRESS_URL)}
            />
          ) : (
            <MenuBarExtra.Item
              title={snap.connecting ? "Connecting to Kiri…" : "Connect Kiri Account…"}
              icon={Icon.Link}
              onAction={() => openCommand("focus-history", "Focus History", { connect: true })}
            />
          )}
          {!snap.connection && (
            <MenuBarExtra.Item title="Open Kiri Website" icon={Icon.Globe} onAction={() => open(KIRI_SITE)} />
          )}
          <MenuBarExtra.Item title="Preferences…" icon={Icon.Gear} onAction={openExtensionPreferences} />
        </MenuBarExtra.Section>
      )}
    </MenuBarExtra>
  );
}
