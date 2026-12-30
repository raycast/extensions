import { Color } from "@raycast/api";
import { DailyPriority } from "./types";

/** Sunsama's daily priorities, highest first. */
export const PRIORITIES: Record<
  DailyPriority,
  { title: string; color: Color }
> = {
  urgent: { title: "Urgent", color: Color.Red },
  important: { title: "Important", color: Color.Orange },
  normal: { title: "Normal", color: Color.Blue },
  low: { title: "Low", color: Color.SecondaryText },
};

export const PRIORITY_KEYS = Object.keys(PRIORITIES) as DailyPriority[];

export function isPriority(value: unknown): value is DailyPriority {
  return typeof value === "string" && value in PRIORITIES;
}
