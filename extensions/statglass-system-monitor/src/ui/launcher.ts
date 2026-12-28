// The few places where Raycast and Tinycast need different things. Everything else is shared.
import { Color, Icon, type List } from "@raycast/api";
import type { Level } from "../charts/theme";

export const IS_TINYCAST = "tinycast" in process.versions;

/** List text is typed to take only named colors, but Tinycast reads these too. */
const pair = (light: string, dark: string) => ({ light, dark }) as unknown as Color;

/**
 * Status text in a list. Raycast adapts its own colors to the background. Tinycast's orange and red are too pale on its
 * light gray, so it gets the strongest ones that still reach 4.5:1 there. Text that dark hardly looks colored, so a bright
 * mark goes with it.
 */
const TEXT: Record<Level, Color> = {
  normal: Color.SecondaryText,
  high: IS_TINYCAST ? pair("#8F3A00", "#FFB340") : Color.Orange,
  critical: IS_TINYCAST ? pair("#AD0000", "#FF7A73") : Color.Red,
};
const MARK = { high: { light: "#E06C00", dark: "#FFB340" }, critical: { light: "#E5001A", dark: "#FF5A52" } };
const mark = (level: Level) =>
  IS_TINYCAST && level !== "normal" ? { icon: { source: Icon.CircleFilled, tintColor: MARK[level] } } : {};

/** A value in a list, in the color of its status. */
export const levelText = (value: string, level: Level): List.Item.Accessory => ({
  ...mark(level),
  text: { value, color: TEXT[level] },
});
export const levelTag = (value: string, level: Level): List.Item.Accessory => ({
  ...mark(level),
  tag: { value, color: TEXT[level] },
});
