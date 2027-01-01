import { ActionPanel, Color, Detail } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { ReactNode } from "react";
import { capitalize, formatNumber, timeAgo } from "../lib/format";
import { levelProgress, metricName, progressBar, skillIconUrl, skillName } from "../lib/skills";
import { getPixelSprite, spriteMarkdown } from "../lib/sprites";
import { usePlayerData } from "../lib/use-player";
import { SpriteSource } from "../lib/use-sprites";
import { ActivityValue, BossValue, Delta, Player, playerProfileUrl, weeklySummary } from "../lib/wom";

const ACCOUNT_TYPES: Record<Player["type"], string> = {
  unknown: "Unknown",
  regular: "Regular",
  ironman: "Ironman",
  hardcore: "Hardcore Ironman",
  ultimate: "Ultimate Ironman",
};

const BUILDS: Record<Player["build"], string> = {
  main: "Main",
  f2p: "Free-to-play",
  lvl3: "Level 3",
  zerker: "Zerker",
  def1: "1 Defence pure",
  hp10: "10 Hitpoints pure",
  f2p_lvl3: "Free-to-play level 3",
};

const GAINS_FAILED = "Couldn't load from Wise Old Man";

type ProfileProps = { username: string; actions: ReactNode };

export function PlayerProfile({ username, actions }: ProfileProps) {
  const { player: playerData, gains: gainsData } = usePlayerData(username);
  const player = playerData.data;
  if (!player?.latestSnapshot) return <LoadingProfile actions={actions} />;
  const gains = gainsData.data;
  const data = player.latestSnapshot.data;
  const overall = data.skills.overall;
  const collections = data.activities.collections_logged?.score ?? -1;
  const week = weeklySummary(gains);

  let weekSection = "_No changes recorded this week._";
  if (gainsData.error && !gains) {
    weekSection = "_Couldn't load this week's gains from Wise Old Man._";
  } else if (week.xp > 0 || week.bossKills > 0) {
    weekSection = `**+${formatNumber(week.xp)} XP** · +${week.levels} levels · +${formatNumber(week.bossKills)} boss kills`;
    if (week.topSkills.length > 0) {
      // Table rows must be on consecutive lines; a blank line ends the table.
      const rows = week.topSkills
        .slice(0, 5)
        .map((s) => `| ${skillName(s.metric)} | +${formatNumber(s.experience.gained)} XP |`);
      weekSection += "\n\n" + ["| Most trained | |", "| :-- | --: |", ...rows].join("\n");
    }
  }

  const markdown = [
    `# ${player.displayName}`,
    `## Total level ${formatNumber(overall.level)}  ·  Combat ${player.combatLevel}`,
    `${formatNumber(overall.experience)} XP · ${rank(overall.rank)}`,
    "## This Week",
    weekSection,
  ].join("\n\n");

  return (
    <Detail
      navigationTitle={player.displayName}
      markdown={markdown}
      metadata={
        <Detail.Metadata>
          <Detail.Metadata.Link
            title="Wise Old Man"
            text={player.displayName}
            target={playerProfileUrl(player.username)}
          />
          <Detail.Metadata.TagList title="Account">
            <Detail.Metadata.TagList.Item
              text={ACCOUNT_TYPES[player.type]}
              color={player.type === "regular" ? Color.SecondaryText : Color.Orange}
            />
            <Detail.Metadata.TagList.Item text={BUILDS[player.build]} color={Color.SecondaryText} />
            {player.status !== "active" && (
              <Detail.Metadata.TagList.Item text={capitalize(player.status)} color={Color.Red} />
            )}
          </Detail.Metadata.TagList>
          <Detail.Metadata.Separator />
          <Detail.Metadata.Label
            title="Efficient Hours Played"
            text={`${formatNumber(Math.round(player.ehp))} (${rank(data.computed.ehp?.rank ?? -1)})`}
          />
          <Detail.Metadata.Label
            title="Efficient Hours Bossed"
            text={`${formatNumber(Math.round(player.ehb))} (${rank(data.computed.ehb?.rank ?? -1)})`}
          />
          <Detail.Metadata.Label
            title="Time to Max"
            text={player.ttm > 0 ? `${formatNumber(Math.ceil(player.ttm))} efficient hours` : "Maxed"}
          />
          <Detail.Metadata.Label title="Collections Logged" text={collections >= 0 ? formatNumber(collections) : "—"} />
          <Detail.Metadata.Separator />
          <Detail.Metadata.Label
            title="Last Updated"
            text={player.updatedAt ? timeAgo(Date.parse(player.updatedAt) / 1000) : "Never"}
          />
          <Detail.Metadata.Label
            title="Tracked Since"
            text={new Date(player.registeredAt).toLocaleDateString("en-US", { month: "short", year: "numeric" })}
          />
        </Detail.Metadata>
      }
      actions={<ActionPanel>{actions}</ActionPanel>}
    />
  );
}

export function SkillProfile({ username, metric, actions }: ProfileProps & { metric: string }) {
  const { data: sprite } = usePromise(getPixelSprite, [`skill-${metric}`, skillIconUrl(metric)]);
  const { player, gains } = usePlayerData(username);
  const skill = player.data?.latestSnapshot?.data.skills[metric];
  if (!skill) return <LoadingProfile actions={actions} />;
  const gained = gains.data?.skills[metric];
  const name = skillName(skill.metric);

  const lines = [spriteMarkdown(sprite, name), `# ${name}`, `## Level ${skill.level}`];
  if (skill.experience < 0) {
    lines.push("_Not ranked on the hiscores yet._");
  } else {
    const progress = levelProgress(skill.level, skill.experience);
    lines.push(
      `**${progress.target}:** ${(progress.fraction * 100).toFixed(1)}%`,
      "`" + progressBar(progress.fraction) + "`",
      progress.remaining > 0 ? `${formatNumber(progress.remaining)} XP to go` : "Complete",
    );
  }

  return (
    <Detail
      navigationTitle={name}
      markdown={lines.join("\n\n")}
      metadata={
        <Detail.Metadata>
          <Detail.Metadata.Label
            title="Experience"
            text={skill.experience >= 0 ? formatNumber(skill.experience) : "—"}
          />
          <Detail.Metadata.Label title="Rank" text={rank(skill.rank)} />
          <Detail.Metadata.Label title="Efficient Hours" text={formatHours(skill.ehp)} />
          <Detail.Metadata.Separator />
          {gains.error && !gains.data ? (
            <Detail.Metadata.Label title="This Week" text={GAINS_FAILED} />
          ) : (
            <>
              <Detail.Metadata.Label title="XP This Week" text={gainText(gained?.experience.gained)} />
              <Detail.Metadata.Label title="Levels This Week" text={gainText(gained?.level.gained)} />
              <Detail.Metadata.Label title="Rank Change This Week" text={rankChange(gained?.rank)} />
            </>
          )}
        </Detail.Metadata>
      }
      actions={<ActionPanel>{actions}</ActionPanel>}
    />
  );
}

export function MetricProfile({
  username,
  metric,
  icon,
  actions,
}: ProfileProps & { metric: string; icon: SpriteSource }) {
  const { data: sprite } = usePromise(getPixelSprite, [icon.key, icon.url]);
  const { player, gains: gainsData } = usePlayerData(username);
  const snapshot = player.data?.latestSnapshot?.data;
  const value: BossValue | ActivityValue | undefined = snapshot?.bosses[metric] ?? snapshot?.activities[metric];
  if (!value) return <LoadingProfile actions={actions} />;
  const gains = gainsData.data;
  const name = metricName(value.metric);
  const isBoss = "kills" in value;
  const amount = isBoss ? value.kills : value.score;
  const gained = isBoss ? gains?.bosses[value.metric] : gains?.activities[value.metric];
  const amountGained = gained && ("kills" in gained ? gained.kills.gained : gained.score.gained);

  return (
    <Detail
      navigationTitle={name}
      markdown={[spriteMarkdown(sprite, name), `# ${name}`, `## ${formatNumber(amount)}${isBoss ? " kills" : ""}`].join(
        "\n\n",
      )}
      metadata={
        <Detail.Metadata>
          <Detail.Metadata.Label title="Rank" text={rank(value.rank)} />
          {isBoss && <Detail.Metadata.Label title="Efficient Hours Bossed" text={formatHours(value.ehb)} />}
          <Detail.Metadata.Separator />
          {gainsData.error && !gains ? (
            <Detail.Metadata.Label title="This Week" text={GAINS_FAILED} />
          ) : (
            <>
              <Detail.Metadata.Label
                title={isBoss ? "Kills This Week" : "Gained This Week"}
                text={gainText(amountGained)}
              />
              <Detail.Metadata.Label title="Rank Change This Week" text={rankChange(gained?.rank)} />
            </>
          )}
        </Detail.Metadata>
      }
      actions={<ActionPanel>{actions}</ActionPanel>}
    />
  );
}

function LoadingProfile({ actions }: { actions: ReactNode }) {
  return <Detail isLoading markdown="" actions={<ActionPanel>{actions}</ActionPanel>} />;
}

function rank(value: number): string {
  return value > 0 ? `Rank ${formatNumber(value)}` : "Unranked";
}

function gainText(value: number | undefined) {
  return value && value > 0 ? { value: `+${formatNumber(value)}`, color: Color.Green } : "—";
}

// A lower rank number is better, so a falling rank is an improvement.
function rankChange(delta: Delta | undefined) {
  if (!delta || delta.start <= 0 || delta.end <= 0 || delta.gained === 0) return "—";
  const places = formatNumber(Math.abs(delta.gained));
  return delta.gained < 0 ? { value: `▲ ${places}`, color: Color.Green } : { value: `▼ ${places}`, color: Color.Red };
}

function formatHours(hours: number): string {
  return hours > 0 ? hours.toLocaleString("en-US", { maximumFractionDigits: 1 }) : "—";
}
