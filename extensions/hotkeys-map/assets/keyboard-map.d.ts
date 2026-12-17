export interface Binding {
  title: string;
  key: string;
  mods: string[];
  combo: string;
  cleared?: boolean;
}
export interface Hotkey extends Binding {
  settingId?: string;
  sub?: string;
  group: string;
}
export interface Alias {
  alias: string;
  title: string;
  group?: string;
}
export interface HotkeysData {
  groups: Record<string, { name: string; color: string }>;
  hotkeys: Hotkey[];
  aliases: Alias[];
}
export type Mode = "map" | "free" | "heatmap";
export type Profile = "macbook" | "tkl" | "full";
export type Layout = "ANSI" | "ISO";
export type Keymap = "QWERTY" | "QWERTZ" | "AZERTY" | "Dvorak" | "Colemak";
export const KEYMAP_ORDER: Keymap[];
export interface Layer {
  name: string;
  hotkeys: Binding[];
}
export interface HyperSettings {
  hyperIncludeShift: boolean;
  hyperKeyPhysical: string;
}
interface HeldKeys {
  primary: string[];
  base: string[];
}
export const MODE_NAMES: Record<Mode, string>;
export const PROFILE_NAMES: Record<Profile, string>;
export const macosLayer: Layer;
export function findConflicts(
  hotkeys: Hotkey[],
  layers: Layer[],
  ignored?: Set<string>,
): { h: Hotkey; reason: string }[];
export function modFilters(
  includeShift: boolean,
): { id: string; label: string }[];
export function matchesModFilter(h: Hotkey, id: string): boolean;
export function heldKeys(id: string, settings: HyperSettings): HeldKeys;
export function renderKeyboardSvg(options: {
  layout: Layout;
  keymap?: Keymap;
  profile: Profile;
  mode: Mode;
  hotkeys: Hotkey[];
  groups: HotkeysData["groups"];
  theme?: "light" | "dark";
  compact?: boolean;
  selectedKey?: string;
  conflictKeys?: string[];
  held?: HeldKeys;
  occupied?: string[];
  overlays?: { key: string; color: string }[];
}): string;
export function getExactModKey(h: Hotkey): string;

export function getCanonicalCombo(h: Binding): string;
export function parseComboQuery(
  query: string,
  hyperIncludeShift: boolean,
): string | undefined;
