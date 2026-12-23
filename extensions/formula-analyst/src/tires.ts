import { Color } from "@raycast/api";

const COLORS: Record<string, Color> = { SOFT: Color.Red, MEDIUM: Color.Yellow, HARD: Color.PrimaryText };

export const tireColor = (compound: string) => COLORS[compound] ?? Color.Blue;

export const tireName = (compound: string) => compound.charAt(0) + compound.slice(1).toLowerCase();
