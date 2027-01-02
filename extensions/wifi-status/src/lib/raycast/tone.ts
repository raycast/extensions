import { Color, List } from "@raycast/api";
import type { Tone } from "../types";

/** Only a problem gets color: orange or red. Good, informational and unmeasured values stay neutral. */
export const isProblem = (t: Tone | undefined): t is "orange" | "red" => t === "orange" || t === "red";

/**
 * One warm accent (Raycast's orange, like the cards' accent) for a problem, orange or red; good,
 * informational and unmeasured values carry no color.
 */
export function accent(t: Tone | undefined): Color | undefined {
  return isProblem(t) ? Color.Orange : undefined;
}

/** The verdict's plain dot: the accent for a problem, grey otherwise. */
export const verdictTint = (t: Tone | undefined): Color => accent(t) ?? Color.SecondaryText;

/**
 * A list row's right side: a tag in the accent only for a problem. Good values, information (a VPN, an
 * unreliable router reading) and "not measured" get no accessory.
 */
export function rowAccessories(t: Tone | undefined, label: string | undefined): List.Item.Accessory[] {
  return label && isProblem(t) ? [{ tag: { value: label, color: Color.Orange } }] : [];
}
