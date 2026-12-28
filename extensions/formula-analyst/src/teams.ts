import { Color, Icon } from "@raycast/api";

const COLORS: Record<string, string> = {
  "Alfa Romeo": "#B12039",
  "Alfa Romeo Racing": "#B12039",
  AlphaTauri: "#5E8FAA",
  Alpine: "#0093CC",
  "Aston Martin": "#229971",
  Audi: "#D5433A",
  Cadillac: "#A08A4F",
  Ferrari: "#E8002D",
  "Force India": "#F596C8",
  "Haas F1 Team": "#8D9296",
  "Kick Sauber": "#3DBB3D",
  McLaren: "#FF8000",
  Mercedes: "#16BFA6",
  RB: "#6692FF",
  "Racing Bulls": "#6692FF",
  "Racing Point": "#F596C8",
  "Red Bull": "#3671C6",
  "Red Bull Racing": "#3671C6",
  Renault: "#E3C100",
  Sauber: "#B12039",
  "Toro Rosso": "#4E7CFF",
  Williams: "#1E88E5",
};

export const teamColor = (team: string) => COLORS[team] ?? "#8D9296";

export function positionIcon(position: number, tintColor: Color.ColorLike = Color.SecondaryText) {
  return { source: Icon[`Number${String(position).padStart(2, "0")}` as keyof typeof Icon], tintColor };
}
