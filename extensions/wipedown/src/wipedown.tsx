import { Action, ActionPanel, Color, environment, Icon, List, openExtensionPreferences } from "@raycast/api";
import { useLocalStorage } from "@raycast/utils";
import { useEffect, useMemo, useState } from "react";
import path from "node:path";
import { browseThemes, CleanOptions, holdLabel, startCleanWithFeedback } from "./lib/engine";
import {
  achievements,
  bestSweep,
  keyboardMap,
  levelFor,
  progressBar,
  readHistory,
  relative,
  Session,
  THEMES,
  themeName,
  visited,
  totalXp,
  weeklyStreak,
} from "./lib/stats";

const PRESETS: { title: string; subtitle: string; icon: Icon; opts: CleanOptions }[] = [
  { title: "Quick Wipe", subtitle: "30 s · keyboard + trackpad", icon: Icon.Bolt, opts: { seconds: 30 } },
  { title: "Full Clean", subtitle: "2 min · keyboard + trackpad", icon: Icon.Stars, opts: { seconds: 120 } },
  {
    title: "Deep Clean",
    subtitle: "5 min · for the crumbs that moved in",
    icon: Icon.Hourglass,
    opts: { seconds: 300 },
  },
  {
    title: "Keyboard Only",
    subtitle: "1 min · trackpad stays on, click Done",
    icon: Icon.Keyboard,
    opts: { seconds: 60, lock: "keyboard" },
  },
  {
    title: "Trackpad Only",
    subtitle: "45 s · press Esc when done",
    icon: Icon.Mouse,
    opts: { seconds: 45, lock: "trackpad" },
  },
  {
    title: "Black Out Screen",
    subtitle: "1 min · black, smudges show up",
    icon: Icon.Monitor,
    opts: { seconds: 60, overlay: "black" },
  },
  {
    title: "Dust Check",
    subtitle: "1 min · white, specks show up",
    icon: Icon.Sun,
    opts: { seconds: 60, overlay: "white" },
  },
];

const GRADE_COLOR: Record<string, Color> = {
  S: Color.Purple,
  A: Color.Green,
  B: Color.Blue,
  C: Color.Orange,
  D: Color.Red,
  screen: Color.SecondaryText,
};
const gradeLabel = (g: string) => (g === "screen" ? "Screen" : g);

function themeImage(id: string): string {
  return encodeURI(`file://${path.join(environment.assetsPath, "themes", `${id}.png`)}`);
}

function StartActions({ opts }: { opts: CleanOptions }) {
  return (
    <>
      <Action title="Start Cleaning" icon={Icon.Play} onAction={() => startCleanWithFeedback(opts)} />
      <ActionPanel.Submenu title="Start with Theme…" icon={Icon.Brush} shortcut={{ modifiers: ["cmd"], key: "t" }}>
        <Action
          title="Surprise Me"
          icon={Icon.Shuffle}
          onAction={() => startCleanWithFeedback({ ...opts, theme: "surprise" })}
        />
        {THEMES.map((t) => (
          <Action key={t.id} title={t.name} onAction={() => startCleanWithFeedback({ ...opts, theme: t.id })} />
        ))}
      </ActionPanel.Submenu>
    </>
  );
}

function SharedActions() {
  return (
    <ActionPanel.Section>
      <Action title="Open Extension Preferences" icon={Icon.Gear} onAction={openExtensionPreferences} />
    </ActionPanel.Section>
  );
}

function sessionMarkdown(s: Session): string {
  const lines = [`# ${gradeLabel(s.grade)} · ${s.overlay === "map" ? themeName(s.theme) : "Black Out Screen"}`, ""];
  const facts: string[] = [];
  if (s.keysHit !== undefined) facts.push(`**${s.keysHit}/${s.keysTotal}** keys`);
  if (s.trackpadCoverage !== undefined) facts.push(`trackpad **${Math.round(s.trackpadCoverage * 100)}%**`);
  if (s.fullSweepSeconds !== undefined)
    facts.push(`full sweep **${s.fullSweepSeconds}s**${s.newBest ? " (new best)" : ""}`);
  if (s.maxCombo >= 4) facts.push(`best combo **×${s.maxCombo}**`);
  facts.push(`**+${s.xp} xp**`);
  lines.push(facts.join(" · "), "");
  if (s.hit) {
    lines.push("```", keyboardMap(s), "```", "");
    if (s.missed?.length) lines.push(`Missed: ${s.missed.join("  ")}`);
    else lines.push("Every key. Spotless.");
  } else if (s.overlay !== "map") {
    lines.push(s.overlay === "black" ? "Screen clean (black)." : "Dust check (white).");
  }
  return lines.join("\n");
}

export default function Command() {
  const [history, setHistory] = useState<Session[]>([]);
  const { value: seen, setValue: setSeen, isLoading: seenLoading } = useLocalStorage<string[]>("seenAchievements", []);

  useEffect(() => {
    setHistory(readHistory());
  }, []);

  const xp = totalXp(history);
  const lvl = levelFor(xp);
  const streak = weeklyStreak(history);
  const pb = bestSweep(history);
  const badges = useMemo(() => achievements(history), [history]);
  const unlocked = badges.filter((b) => b.unlockedAt);
  // what had been seen when the list opened: new badges stay marked for this whole visit
  const [seenAtOpen, setSeenAtOpen] = useState<string[] | undefined>(undefined);
  useEffect(() => {
    if (!seenLoading && seenAtOpen === undefined) setSeenAtOpen(seen ?? []);
  }, [seenLoading]);
  const fresh = seenAtOpen ? unlocked.filter((b) => !seenAtOpen.includes(b.id)).map((b) => b.id) : [];

  useEffect(() => {
    // viewing the list counts as seeing them, so the next visit won't mark them again
    if (fresh.length) setSeen(unlocked.map((b) => b.id));
  }, [fresh.length]);

  const profile = [
    `# Level ${lvl.level} · ${lvl.title}`,
    "",
    `\`${progressBar(lvl.into / lvl.span)}\`  ${lvl.into}/${lvl.span} xp to level ${lvl.level + 1}`,
    "",
    "| | |",
    "|---|---|",
    `| Cleans | ${history.length} |`,
    `| Total xp | ${xp} |`,
    `| Best full sweep | ${pb ? `${pb}s` : "not yet"} |`,
    `| Weekly streak | ${streak ? `${streak} week${streak > 1 ? "s" : ""}` : "start one this week"} |`,
    `| Achievements | ${unlocked.length}/${badges.length} |`,
    "",
    history.length
      ? `Last clean ${relative(history[0].end)}, grade **${gradeLabel(history[0].grade)}**.`
      : "Start a clean to earn your first xp.",
    "",
    "## Things to try",
    "",
    `- **Hold both ⌘** for ${holdLabel()} to unlock early`,
    "- **Browse Themes** to flip through every world live, with ← and →",
    "- **Double-tap both ⌥** mid-clean to jump to another world",
    "- **Wipe every key** for a full sweep: the clock is running, beat your best",
    "- **Black Out Screen** turns every display black so smudges show up; **Dust Check** goes white for specks",
    "- **Lock Keyboard Only** keeps the trackpad on, so you can click Done",
    "- **⌘T** on any preset to pick the world",
    "- Give **Start Wipedown** a hotkey in Raycast settings",
  ].join("\n");

  return (
    <List isShowingDetail searchBarPlaceholder="Presets, themes, achievements, history">
      <List.Section title="You">
        <List.Item
          title={`Level ${lvl.level} · ${lvl.title}`}
          icon={{ source: Icon.Trophy, tintColor: Color.Yellow }}
          accessories={fresh.length ? [{ tag: { value: `${fresh.length} new`, color: Color.Yellow } }] : []}
          detail={<List.Item.Detail markdown={profile} />}
          actions={
            <ActionPanel>
              <StartActions opts={{}} />
              <SharedActions />
            </ActionPanel>
          }
        />
      </List.Section>

      <List.Section title="Start">
        {PRESETS.map((p) => (
          <List.Item
            key={p.title}
            title={p.title}
            subtitle={p.subtitle}
            icon={p.icon}
            detail={
              <List.Item.Detail
                markdown={`# ${p.title}\n\n${p.subtitle}.\n\nUnlock any time: hold **left ⌘ + right ⌘** for ${holdLabel()}.${p.opts.lock === "keyboard" ? " Or click **Done cleaning**." : ""}${p.opts.lock === "trackpad" ? " Or press **Esc**." : ""}`}
              />
            }
            actions={
              <ActionPanel>
                <StartActions opts={p.opts} />
                <SharedActions />
              </ActionPanel>
            }
          />
        ))}
      </List.Section>

      <List.Section title="Themes" subtitle="Same game, different world">
        <List.Item
          title="Browse Themes Live"
          subtitle="Full screen · ← → to flip · type to try · Esc closes"
          icon={Icon.Eye}
          detail={
            <List.Item.Detail
              markdown={
                "# Browse Themes Live\n\nOpens the real thing, full screen. Press **←** and **→** to flip through every world, type to watch keys light up, and press **Esc** to close.\n\nNothing is locked and nothing is scored."
              }
            />
          }
          actions={
            <ActionPanel>
              <Action title="Browse Themes" icon={Icon.Eye} onAction={() => browseThemes()} />
              <SharedActions />
            </ActionPanel>
          }
        />
        <List.Item
          title="Surprise Me"
          subtitle="A different world every clean"
          icon={Icon.Shuffle}
          detail={
            <List.Item.Detail
              markdown={
                "# Surprise Me\n\nPicks one of the six worlds at random, every time. The keyboard, the timer and the score never change. Only the world around them does."
              }
            />
          }
          actions={
            <ActionPanel>
              <Action
                title="Start Cleaning"
                icon={Icon.Play}
                onAction={() => startCleanWithFeedback({ theme: "surprise" })}
              />
              <SharedActions />
            </ActionPanel>
          }
        />
        {THEMES.map((t) => (
          <List.Item
            key={t.id}
            title={t.name}
            subtitle={t.line}
            icon={t.icon}
            accessories={visited(history, t.id) ? [{ icon: Icon.CheckCircle, tooltip: "Cleaned here" }] : []}
            detail={<List.Item.Detail markdown={`![${t.name}](${themeImage(t.id)})\n\n**${t.name}.** ${t.line}`} />}
            actions={
              <ActionPanel>
                <Action title="Preview Live" icon={Icon.Eye} onAction={() => browseThemes(t.id)} />
                <Action
                  title={`Clean in ${t.name}`}
                  icon={Icon.Play}
                  onAction={() => startCleanWithFeedback({ theme: t.id })}
                />
                <SharedActions />
              </ActionPanel>
            }
          />
        ))}
      </List.Section>

      <List.Section title="Achievements" subtitle={`${unlocked.length}/${badges.length}`}>
        {badges.map((b) => (
          <List.Item
            key={b.id}
            title={b.unlockedAt ? b.title : `${b.title} (locked)`}
            subtitle={b.hint}
            icon={b.unlockedAt ? b.icon : Icon.Lock}
            accessories={
              b.unlockedAt
                ? [
                    fresh.includes(b.id)
                      ? { tag: { value: "new", color: Color.Yellow } }
                      : { text: relative(b.unlockedAt) },
                  ]
                : []
            }
            detail={
              <List.Item.Detail
                markdown={`# ${b.unlockedAt ? b.icon : "🔒"} ${b.title}\n\n${b.hint}\n\n${b.unlockedAt ? `Earned ${relative(b.unlockedAt)}.` : "Not yet."}`}
              />
            }
            actions={
              <ActionPanel>
                <StartActions opts={{}} />
              </ActionPanel>
            }
          />
        ))}
      </List.Section>

      <List.Section title="History" subtitle={history.length ? `${history.length} cleans` : undefined}>
        {history.slice(0, 100).map((s) => (
          <List.Item
            key={s.start}
            title={relative(s.end)}
            subtitle={
              s.overlay === "map"
                ? `${themeName(s.theme)} · ${s.lock === "all" ? "keyboard + trackpad" : s.lock}`
                : "Black Out Screen"
            }
            icon={{ source: Icon.Circle, tintColor: GRADE_COLOR[s.grade] }}
            accessories={[{ tag: { value: gradeLabel(s.grade), color: GRADE_COLOR[s.grade] } }, { text: `+${s.xp}` }]}
            detail={<List.Item.Detail markdown={sessionMarkdown(s)} />}
            actions={
              <ActionPanel>
                <Action
                  title="Clean Again"
                  icon={Icon.Play}
                  onAction={() => startCleanWithFeedback({ lock: s.lock, overlay: s.overlay, theme: s.theme })}
                />
                <SharedActions />
              </ActionPanel>
            }
          />
        ))}
      </List.Section>
    </List>
  );
}
