import { Color, Icon, Image, List } from "@raycast/api";
import { Game, GameSide } from "../api/espn";

export function teamIcon(logo?: string): Image.ImageLike {
  return logo ? { source: logo, fallback: Icon.Trophy } : Icon.Trophy;
}

export function stateTag(game: Game): List.Item.Accessory {
  if (game.state === "in") return { tag: { value: game.detail, color: Color.Red }, tooltip: "Live" };
  if (game.state === "post") return { tag: { value: game.detail, color: Color.SecondaryText } };
  return { text: game.detail, icon: Icon.Calendar, tooltip: game.date.toLocaleString() };
}

function sideText(side: GameSide, showScore: boolean) {
  return showScore ? `${side.team.abbreviation} ${side.score ?? "-"}` : side.team.abbreviation;
}

/** "DEN 10 @ KC 31" or "DEN @ KC" */
export function matchupTitle(game: Game): string {
  const showScore = game.state !== "pre";
  return `${sideText(game.away, showScore)}  @  ${sideText(game.home, showScore)}`;
}

/** Result for a specific team, e.g. "W 31–10" */
export function resultFor(game: Game, teamId: string): { text: string; color: Color } | undefined {
  if (game.state !== "post" || !game.completed) return undefined;
  const us = game.home.team.id === teamId ? game.home : game.away;
  const them = us === game.home ? game.away : game.home;
  const a = Number(us.score);
  const b = Number(them.score);
  if (Number.isNaN(a) || Number.isNaN(b)) return undefined;
  const letter = us.winner ? "W" : them.winner ? "L" : a > b ? "W" : a < b ? "L" : "T";
  const color = letter === "W" ? Color.Green : letter === "L" ? Color.Red : Color.Yellow;
  return { text: `${letter} ${us.score}–${them.score}`, color };
}

export function gameMarkdown(game: Game): string {
  const row = (s: GameSide) =>
    `| ${s.team.logo ? `<img src="${s.team.logo}" width="28" height="28">` : ""} | **${s.team.name}** | ${s.record ?? ""} | ${game.state === "pre" ? "" : (s.score ?? "")} |`;
  return [
    `### ${game.name}`,
    "",
    "| | Team | Record | Score |",
    "|---|---|---|---|",
    row(game.away),
    row(game.home),
    "",
    `**${game.state === "pre" ? game.date.toLocaleString() : game.detail}**`,
    game.venue ? `\n${game.venue}` : "",
    game.broadcast ? `\nTV: ${game.broadcast}` : "",
  ].join("\n");
}

const logoImg = (url?: string) => (url ? `![](${url}?raycast-width=44&raycast-height=44)` : "");

/** One compact scoreline for detail panes that also show metadata, e.g. "[logo] NE 21  @  KC 17 [logo]". */
export function scorelineMarkdown(game: Game): string {
  const side = (s: GameSide) =>
    game.state === "pre" ? `**${s.team.abbreviation}**` : `**${s.team.abbreviation} ${s.score ?? "-"}**`;
  return `### ${logoImg(game.away.team.logo)} ${side(game.away)} @ ${side(game.home)} ${logoImg(game.home.team.logo)}`;
}
