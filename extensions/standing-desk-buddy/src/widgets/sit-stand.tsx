import { Action, ActionPanel, Color, Icon, Image, Widget } from "@raycast/api";
import { useEffect, useRef, useState } from "react";
import {
  MINUTE,
  Posture,
  State,
  dayKey,
  formatMinutes,
  hotTier,
  idleMs,
  loadState,
  readSettings,
  rollOver,
  saveState,
  startOfDay,
  switchTo,
  update,
} from "../lib/tracker";
// ---------------------------------------------------------------------------
// The look: "Hot Seat", starring Bean. Bean's body is a mood ring: blue and content
// on a cool seat, amber and side-eyeing as it warms, red and panicking (then on fire)
// when overdue, mint when standing, gold for the goal. Away, Bean's gone and the chair
// naps. Art lives in assets/bean-*.png (one outlined set for light and dark), drawn by
// scripts/generate-icons.mjs.
// ---------------------------------------------------------------------------

/** The palette, matched to the glyph artwork. */
const INK = {
  cool: { light: "#3B82F6", dark: "#6AA2FF" },
  warm: { light: "#F08C00", dark: "#FFB13B" },
  hot: { light: "#E5484D", dark: "#FF6369" },
  mint: { light: "#11A36A", dark: "#3DD68C" },
  gold: { light: "#D9A400", dark: "#FFD43B" },
  mute: { light: "#8E8E93", dark: "#A1A1A6" },
} satisfies Record<string, Color.Dynamic>;

type Glyph = "sit-cool" | "sit-warm" | `hot-${0 | 1 | 2 | 3}` | "leap" | "stand" | "goal" | "flag" | "away";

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
  done: ["Legs done today", "Goal crushed", "Legendary legs"],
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

/** The goal ring's line: progress, a push near the end, a rotating cheer once it's done. */
function goalLine(s: State, standingToday: number, goalMs: number) {
  const left = goalMs - standingToday;
  if (left <= 0) return pick(LINES.done, startOfDay(s.since));
  if (left <= 15 * MINUTE) return `${formatMinutes(left + MINUTE - 1)} to go!`;
  return `of ${formatMinutes(goalMs)} stood`;
}

export default function SitStand() {
  const { goalMs, remindMs, afkMs } = readSettings();

  const [state, setState] = useState<State>();
  const stateRef = useRef<State>(undefined);

  async function commit(next: State) {
    stateRef.current = next;
    setState(next);
    await saveState(next);
  }

  useEffect(() => {
    const tick = () => {
      if (stateRef.current) commit(update(stateRef.current, Date.now(), idleMs(), afkMs));
    };
    loadState(Date.now()).then((s) => commit(update(s, Date.now(), idleMs(), afkMs)));
    // Refresh every 15s so the rings and AFK detection stay current while the card is visible.
    const id = setInterval(tick, 15_000);
    return () => clearInterval(id);
  }, []);

  if (!state) {
    return (
      <Widget.Gauges isLoading>
        <Widget.EmptyState title="Standing Desk Buddy" subtitle="Checking the seat…" />
      </Widget.Gauges>
    );
  }

  const now = Date.now();
  const stretch = now - state.since;
  const standingToday = state.standingMs + (state.posture === "standing" ? stretch : 0);
  const sittingToday = state.sittingMs + (state.posture === "sitting" ? stretch : 0);
  const deskTime = standingToday + sittingToday;
  const goalReached = standingToday >= goalMs;
  const seat = seatLook(state, stretch, remindMs, goalMs, standingToday);

  async function setPosture(posture: Posture) {
    const t = Date.now();
    // Remember a stand-up that rescued you from an overdue sit, for the celebration line.
    const escaped = posture === "standing" && state!.posture === "sitting" && t - state!.since >= remindMs;
    await commit({ ...switchTo(rollOver(state!, t), posture, t), lastSeen: t, escaped });
  }

  async function resetToday() {
    const t = Date.now();
    await commit({ ...state!, since: t, day: dayKey(t), standingMs: 0, sittingMs: 0, lastSeen: t });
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
        icon={glyph(goalReached ? "goal" : "flag")}
        value={formatMinutes(standingToday)}
        subtitle={goalLine(state, standingToday, goalMs)}
        fraction={Math.min(1, standingToday / goalMs)}
        color={goalReached ? INK.gold : INK.mint}
        tooltip={
          `Stood ${formatMinutes(standingToday)} of ${formatMinutes(goalMs)}` +
          (deskTime
            ? `, sat ${formatMinutes(sittingToday)} (${Math.round((sittingToday / deskTime) * 100)}% of desk time)`
            : "")
        }
      />
    </Widget.Gauges>
  );
}
