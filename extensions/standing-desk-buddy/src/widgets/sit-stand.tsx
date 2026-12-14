import { Action, ActionPanel, Alert, Color, Icon, Image, Toast, Widget, confirmAlert, showToast } from "@raycast/api";
import { useEffect, useState } from "react";
import {
  MINUTE,
  Posture,
  State,
  dayKey,
  formatMinutes,
  hotTier,
  idleMs,
  mutate,
  readSettings,
  rollOver,
  startOfDay,
  switchTo,
  update,
} from "../lib/tracker";
// ---------------------------------------------------------------------------
// The look: "Hot Seat", starring Bean. Bean's body is a mood ring: blue and content
// on a cool seat, amber and side-eyeing as it warms, red and panicking (then on fire)
// when overdue, mint when standing, gold for the goal. Away, Bean's gone and the chair
// naps. The goal ring has its own object, a magic beanstalk: the standing time you bank
// is a bean you plant, and it sprouts, blooms, then grows through the clouds to the stars. Art lives in assets/bean-*.png
// (one outlined set for light and dark).
// ---------------------------------------------------------------------------

/** The palette, matched to the glyph artwork. */
const INK = {
  cool: { light: "#3B82F6", dark: "#6AA2FF" },
  warm: { light: "#F08C00", dark: "#FFB13B" },
  hot: { light: "#E5484D", dark: "#FF6369" },
  mint: { light: "#11A36A", dark: "#3DD68C" },
  gold: { light: "#D9A400", dark: "#FFD43B" },
  mute: { light: "#8E8E93", dark: "#A1A1A6" },
  blaze: { light: "#F2600C", dark: "#FF7A2E" },
  rose: { light: "#E0338A", dark: "#FF5FAE" },
  cosmic: { light: "#7C4DFF", dark: "#A58BFF" },
} satisfies Record<string, Color.Dynamic>;

type Glyph =
  | "sit-cool"
  | "sit-warm"
  | `hot-${0 | 1 | 2 | 3}`
  | "leap"
  | "stand"
  | "away"
  | "goal"
  | `stalk-${0 | 1 | 2 | 3}`
  | "stalk-bloom"
  | `stalk-up-${1 | 2 | 3}`;

/** A full-colour glyph. Not tinted: the colour is in the art. */
const glyph = (name: Glyph): Image => ({ source: `bean-${name}.png` });

/** The seat gets warm at two thirds of the reminder time. */
const WARM_AT = 0.66;
/** How long the "you escaped" and "goal!" moments stay on the card. */
const CELEBRATE_MS = 3 * MINUTE;

/** Copy pools. One line is picked per stretch, so it stays put between refreshes and changes next time. */
const LINES = {
  cool: ["Seat's cool", "Comfy. For now", "Chair's chill", "All settled in"],
  warm: ["Seat's warming", "Getting toasty", "Feeling warm?", "Chair's heating up"],
  // Overdue, getting ruder: 0-5, 5-15, 15-30 and 30+ minutes past the nudge.
  hot: [
    ["Hot seat. Stand up", "Up you get", "Chair says: leave", "Rise and shine"],
    ["Seat's smoking", "Smell that?", "Something's sizzling"],
    ["Chair's melting", "Seat's on fire", "Call the fire dept"],
    ["You're fused to it", "Chair owns you now", "Send a search party"],
  ],
  escaped: ["Saved from the fire", "Phew. Seat saved", "Heroic exit"],
  standing: ["Seat's cooling", "Look at you go", "Legs online", "Tall and proud"],
  goal: ["Goal! Legs win", "Goal smashed!", "That's the goal!"],
  bonus: ["Bonus round", "Show-off", "Overachiever"],
  away: ["Seat's empty", "Gone walkabout", "Chair's napping", "Out and about"],
  done: ["In full bloom", "Goal crushed", "Blooming lovely"],
  // Goal progress, by quarter.
  stalk: ["Seed planted", "Sprouting", "Growing tall", "About to bloom"],
};

/** A stable pick from a pool: same seed, same line. */
function pick(pool: string[], seed: number) {
  let h = Math.floor(seed / 1000) | 0;
  h = Math.imul(h ^ (h >>> 16), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return pool[((h ^ (h >>> 16)) >>> 0) % pool.length];
}

type Look = { glyph: Glyph; color: Color.Dynamic; fraction: number; line: string; tooltip: string };

/** How the seat ring looks: glyph, colour, fill, one line of copy, and the detail on hover. */
function seatLook(s: State, stretch: number, remindMs: number, goalMs: number, standingToday: number): Look {
  const heat = Math.min(1, stretch / remindMs);
  const seed = s.since;
  if (s.posture === "away") {
    return {
      glyph: "away",
      color: INK.mute,
      fraction: 0,
      line: pick(LINES.away, seed),
      tooltip: `Away ${formatMinutes(stretch)}, not counted. Back at the keys and it picks up again`,
    };
  }
  if (s.posture === "standing") {
    const reached = standingToday >= goalMs;
    // The goal fell during this stretch, a moment ago.
    if (reached && s.standingMs < goalMs && standingToday - goalMs < CELEBRATE_MS) {
      return {
        glyph: "goal",
        color: INK.gold,
        fraction: 1,
        line: pick(LINES.goal, seed),
        tooltip: `${formatMinutes(goalMs)} on your feet today. Take a bow (standing, obviously)`,
      };
    }
    if (s.escaped && stretch < CELEBRATE_MS) {
      return {
        glyph: "leap",
        color: INK.mint,
        fraction: heat,
        line: pick(LINES.escaped, seed),
        tooltip: "Off the hot seat. The chair thanks you",
      };
    }
    return {
      glyph: "stand",
      color: INK.mint,
      fraction: heat,
      line: pick(reached ? LINES.bonus : LINES.standing, seed),
      tooltip: `On your feet for ${formatMinutes(stretch)}. Enter when you sit back down`,
    };
  }
  if (stretch >= remindMs) {
    const tier = hotTier(stretch - remindMs);
    return {
      glyph: `hot-${tier}`,
      color: INK.hot,
      fraction: 1,
      line: pick(LINES.hot[tier], seed + tier * 1000),
      tooltip: `Sitting ${formatMinutes(stretch)}, ${formatMinutes(stretch - remindMs)} past your nudge. Enter to stand up`,
    };
  }
  const warm = heat >= WARM_AT;
  return {
    glyph: warm ? "sit-warm" : "sit-cool",
    color: warm ? INK.warm : INK.cool,
    fraction: heat,
    line: pick(warm ? LINES.warm : LINES.cool, seed),
    tooltip: `Stand-up nudge in ${formatMinutes(remindMs - stretch + MINUTE - 1)}`,
  };
}

/**
 * The goal ring's beanstalk: four quarters of growth, a bloom at 100%, then through the clouds (150%),
 * above them (200%) and up to the stars (300%).
 */
function goalLook(s: State, standingToday: number, goalMs: number) {
  const ratio = standingToday / goalMs;
  const left = goalMs - standingToday;
  if (ratio < 1) {
    const quarter = Math.min(3, Math.floor(ratio * 4)) as 0 | 1 | 2 | 3;
    return {
      glyph: `stalk-${quarter}` as Glyph,
      color: INK.mint,
      line: left <= 15 * MINUTE ? `${formatMinutes(left + MINUTE - 1)} to go!` : LINES.stalk[quarter],
    };
  }
  if (ratio < 1.5)
    return { glyph: "stalk-bloom" as Glyph, color: INK.gold, line: pick(LINES.done, startOfDay(s.since)) };
  if (ratio < 2) return { glyph: "stalk-up-1" as Glyph, color: INK.blaze, line: "Above the clouds" };
  if (ratio < 3) return { glyph: "stalk-up-2" as Glyph, color: INK.rose, line: "Sky-high stalk" };
  return { glyph: "stalk-up-3" as Glyph, color: INK.cosmic, line: "Stalk to the stars" };
}

export default function SitStand() {
  const { goalMs, remindMs, afkMs } = readSettings();

  const [state, setState] = useState<State>();
  const [failed, setFailed] = useState(false);

  /** Applies a change to the latest saved state; the card only updates once the save worked. Throws on failure. */
  async function apply(change: (s: State, now: number) => State) {
    setState(await mutate(change));
    setFailed(false);
  }

  /** Background refresh: a failure stays on the card (empty state with Try Again). */
  async function refresh() {
    try {
      await apply((s, now) => update(s, now, idleMs(), afkMs));
    } catch (error) {
      console.error("Standing Desk Buddy: couldn't refresh", error);
      setFailed(true);
    }
  }

  /** A button the user pressed: a failure is reported with a toast, never swallowed. */
  async function act(what: string, change: (s: State, now: number) => State) {
    try {
      await apply(change);
    } catch (error) {
      await showToast({
        style: Toast.Style.Failure,
        title: `Couldn't ${what}`,
        message: error instanceof Error ? error.message : String(error),
      });
    }
  }

  useEffect(() => {
    refresh();
    // Re-read storage every 15s: picks up the reminder's changes and keeps the rings and AFK detection current.
    const id = setInterval(refresh, 15_000);
    return () => clearInterval(id);
  }, []);

  const emptyState = failed ? (
    <Widget.EmptyState title="Bean lost the seat" subtitle="Couldn't load your times. Press Enter to try again" />
  ) : (
    <Widget.EmptyState title="Standing Desk Buddy" subtitle="Checking the seat…" />
  );

  if (!state) {
    return (
      <Widget.Gauges
        isLoading={!failed}
        actions={
          <ActionPanel>
            <Action title="Try Again" icon={Icon.ArrowClockwise} onAction={refresh} />
          </ActionPanel>
        }
      >
        {emptyState}
      </Widget.Gauges>
    );
  }

  const now = Date.now();
  const stretch = now - state.since;
  const standingToday = state.standingMs + (state.posture === "standing" ? stretch : 0);
  const sittingToday = state.sittingMs + (state.posture === "sitting" ? stretch : 0);
  const deskTime = standingToday + sittingToday;
  const seat = seatLook(state, stretch, remindMs, goalMs, standingToday);
  const goal = goalLook(state, standingToday, goalMs);

  function setPosture(posture: Posture) {
    const what = posture === "away" ? "step away" : posture === "standing" ? "stand up" : "sit down";
    return act(what, (s, t) => {
      // Remember a stand-up that rescued you from an overdue sit, for the celebration line.
      const escaped = posture === "standing" && s.posture === "sitting" && t - s.since >= remindMs;
      return { ...switchTo(rollOver(s, t), posture, t), lastSeen: t, escaped };
    });
  }

  async function resetToday() {
    const confirmed = await confirmAlert({
      title: "Reset today's times?",
      message: "Bean forgets today's sitting and standing. This can't be undone.",
      icon: Icon.ArrowCounterClockwise,
      primaryAction: { title: "Reset Today", style: Alert.ActionStyle.Destructive },
    });
    if (!confirmed) return;
    await act("reset today", (s, t) => ({ ...s, since: t, day: dayKey(t), standingMs: 0, sittingMs: 0, lastSeen: t }));
  }

  const primary =
    state.posture === "away" ? (
      <Action title="I'm Back" icon={Icon.Desktop} onAction={() => setPosture("sitting")} />
    ) : state.posture === "standing" ? (
      <Action title="Take a Seat" icon={Icon.Desktop} onAction={() => setPosture("sitting")} />
    ) : (
      <Action
        title={stretch >= remindMs ? "Escape Hot Seat" : "Stand up"}
        icon={Icon.Footprints}
        onAction={() => setPosture("standing")}
      />
    );

  return (
    <Widget.Gauges
      isLoading={false}
      actions={
        <ActionPanel>
          {primary}
          {state.posture !== "away" && (
            <Action title="Step Away" icon={Icon.MugSteam} onAction={() => setPosture("away")} />
          )}
          <Action
            title="Reset Today"
            icon={Icon.ArrowCounterClockwise}
            style={Action.Style.Destructive}
            onAction={resetToday}
          />
        </ActionPanel>
      }
    >
      {emptyState}
      <Widget.Gauges.Item
        id="seat"
        title="The Seat"
        icon={glyph(seat.glyph)}
        value={formatMinutes(stretch)}
        subtitle={seat.line}
        fraction={seat.fraction}
        color={seat.color}
        tooltip={seat.tooltip}
      />
      <Widget.Gauges.Item
        id="goal"
        title="Standing Goal"
        icon={glyph(goal.glyph)}
        value={formatMinutes(standingToday)}
        subtitle={goal.line}
        fraction={Math.min(1, standingToday / goalMs)}
        color={goal.color}
        tooltip={
          `Stood ${formatMinutes(standingToday)} of ${formatMinutes(goalMs)} (${Math.floor((standingToday / goalMs) * 100)}%)` +
          (deskTime
            ? `, sat ${formatMinutes(sittingToday)} (${Math.round((sittingToday / deskTime) * 100)}% of desk time)`
            : "")
        }
      />
    </Widget.Gauges>
  );
}
