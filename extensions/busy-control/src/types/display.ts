export const FONTS = ["tiny", "small", "normal", "condensed", "bold", "large", "extra_large"] as const;
export type Font = (typeof FONTS)[number];

export const DEVICE_MODES = ["busy", "custom", "off", "apps", "settings"] as const;
export type DeviceMode = (typeof DEVICE_MODES)[number];

export type Brightness = "auto" | number;

interface ElementBase {
  id: string;
  /** Seconds; 0 keeps the element until it is cleared. */
  timeout: number;
  x?: number;
  y?: number;
  align?: "top_left" | "mid_left" | "center";
  display?: "front" | "back";
}

export type AssetSource = { path: string } | { stock_path: string };

export type TextElement = ElementBase & {
  type: "text";
  text: string;
  font: Font;
  color: string;
  width?: number;
  scroll_rate?: number;
  scroll_start_delay?: number;
  scroll_repeat_delay?: number;
};
export type ImageElement = ElementBase & { type: "image" } & AssetSource;
export type AnimationElement = ElementBase & { type: "animation"; loop: boolean } & AssetSource;
export type DisplayElement = TextElement | ImageElement | AnimationElement;

export interface DrawRequest {
  application_name: string;
  priority: number;
  elements: DisplayElement[];
}
