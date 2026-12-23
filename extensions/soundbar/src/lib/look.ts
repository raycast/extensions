import { Application, Color, Icon, Image, environment, getApplications } from "@raycast/api";
import { useCachedPromise } from "@raycast/utils";
import { existsSync } from "node:fs";
import { AppSound, Battery, OutputDevice, Song } from "./types";

// MARK: - SoundBar's colours

const dark = () => environment.appearance === "dark";

/** SoundBar's orange: a level someone set, a choice that is on. A touch deeper on a light background. */
export const tint = () => (dark() ? "#FF5A1F" : "#E84E17");
/** The top of a level past 100%: the same orange, brighter in the dark and deeper in the light. */
const hot = () => (dark() ? "#FFB37A" : "#B5380A");
/** Muted, and nothing else. */
export const mutedColor = () => (dark() ? "#FF5C5C" : "#D63B3B");
/** The microphone. */
export const micColor = () => (dark() ? "#FFB33D" : "#D98A0B");
/** An equalizer that is on. */
export const equalizerColor = () => (dark() ? "#A78BFF" : "#7450E8");
/** An app playing somewhere of its own. */
export const routeColor = () => (dark() ? "#5FA2FF" : "#2F74E0");
/** A battery with plenty left, and a call. */
export const fineColor = () => (dark() ? "#30D158" : "#1E9E45");

const markup = (body: string, width: number, height: number) =>
  `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">${body}</svg>`;

/** A drawing as an icon's source, encoded the way Raycast's own progress icons are. */
const asIcon = (body: string, size: number) => `data:image/svg+xml,${encodeURIComponent(markup(body, size, size))}`;

/** A drawing as a picture for markdown: base64, so nothing in it can end the link early. */
const asPicture = (body: string, width: number, height: number) =>
  `data:image/svg+xml;base64,${Buffer.from(markup(body, width, height)).toString("base64")}`;

// MARK: - A level, drawn

/**
 * Five rising bars lit to a level, as a volume reads everywhere: 60% lights three, and any level
 * above nothing lights the first. Past 100% every bar is lit and the tallest ones turn brighter,
 * as far as the level goes towards 200%. The figure beside it is the exact one.
 */
export function levelBars(value: number | null | undefined, color: string = tint()): Image.ImageLike {
  const level = Math.max(0, Math.min(200, value ?? 0));
  const count = 5;
  const width = 2.2;
  const gap = 1.25;
  const lit = level > 0 ? Math.max(1, Math.round((Math.min(level, 100) / 100) * count)) : 0;
  const heated = Math.round((Math.max(0, level - 100) / 100) * count);
  let bars = "";
  for (let index = 0; index < count; index++) {
    const height = 4 + index * 2.75;
    const x = 0.2 + index * (width + gap);
    const y = 15.5 - height;
    const isLit = index < lit;
    const isHot = index >= count - heated;
    bars += `<rect x="${x}" y="${y}" width="${width}" height="${height}" rx="1.1" fill="${isLit && isHot ? hot() : color}"${
      isLit ? "" : ' fill-opacity="0.24"'
    }/>`;
  }
  return { source: asIcon(bars, 16) };
}

/** A percent as SoundBar writes it. */
export function percent(value: number | null | undefined): string {
  return value === null || value === undefined ? "–" : `${Math.round(value)}%`;
}

// A row's text takes only Raycast's own colours, so what a row says in words is red or plain, and
// SoundBar's orange is carried by what is drawn beside it.
type Accessory = {
  icon?: Image.ImageLike;
  text?: { value: string; color?: Color };
  tooltip?: string;
};

/**
 * A volume at the end of a row: the bars and the figure. Muted is red and says so; past 100% the
 * tallest bars turn brighter.
 */
export function levelAccessory(
  value: number | null | undefined,
  muted: boolean,
  options: { color?: string; tooltip?: string } = {},
): Accessory {
  if (muted) {
    return {
      icon: { source: Icon.SpeakerOff, tintColor: Color.Red },
      text: { value: "Muted", color: Color.Red },
      tooltip: value === null || value === undefined ? "Muted" : `Muted, at ${percent(value)} when it comes back`,
    };
  }
  if (value === null || value === undefined) return { text: { value: "–", color: Color.SecondaryText } };
  const color = options.color ?? tint();
  return {
    icon: levelBars(value, color),
    text: { value: percent(value), color: Color.PrimaryText },
    tooltip: options.tooltip ?? (value > 100 ? "Boosted past the app’s own volume" : undefined),
  };
}

/**
 * A slider drawn at a level, for a detail panel: the track, the level filled in, and the knob.
 * An app's track runs to 200% with a mark at 100%, the app as it plays without SoundBar.
 */
export function slider(value: number | null | undefined, options: { max?: number; muted?: boolean; color?: string }) {
  const max = options.max ?? 100;
  const level = Math.max(0, Math.min(max, value ?? 0));
  const width = 380;
  const height = 26;
  const pad = 8;
  const radius = height / 2;
  const fill = Math.max(height, (level / max) * width);
  const mark = (100 / max) * width;
  const color = options.muted ? (dark() ? "#6E6E73" : "#A7A7AD") : (options.color ?? tint());
  const end = options.muted || options.color ? color : hot();
  const track = dark() ? "#FFFFFF" : "#000000";
  const body = `
    <defs>
      <linearGradient id="level" x1="0" x2="${width}" y1="0" y2="0" gradientUnits="userSpaceOnUse">
        <stop offset="0" stop-color="${color}"/>
        <stop offset="${mark / width}" stop-color="${color}"/>
        <stop offset="1" stop-color="${end}"/>
      </linearGradient>
    </defs>
    <g transform="translate(0 ${pad})">
      <rect width="${width}" height="${height}" rx="${radius}" fill="${track}" fill-opacity="${dark() ? 0.1 : 0.07}"/>
      <rect width="${fill}" height="${height}" rx="${radius}" fill="url(#level)"/>
      ${
        max > 100
          ? `<rect x="${mark - 1}" y="-5" width="2" height="${height + 10}" rx="1" fill="${track}" fill-opacity="${dark() ? 0.5 : 0.35}"/>`
          : ""
      }
      <circle cx="${fill - radius}" cy="${radius}" r="${radius - 4}" fill="#FFFFFF"/>
    </g>`;
  return asPicture(body, width, height + pad * 2);
}

// MARK: - App icons

/** The installed apps by bundle identifier, for each row's icon, and whether they are still being read. */
export function useApps() {
  const { data, isLoading } = useCachedPromise(async () => {
    const apps: Application[] = await getApplications();
    return Object.fromEntries(apps.filter((app) => app.bundleId).map((app) => [app.bundleId as string, app.path]));
  });
  return { paths: data ?? {}, isLoading: isLoading && !data };
}

/** The installed apps by bundle identifier, for each row's icon. */
export function useAppPaths() {
  return useApps().paths;
}

/** An app's own icon when Raycast can find the app, else a speaker. */
export function appIcon(app: Pick<AppSound, "id">, paths: Record<string, string>): Image.ImageLike {
  const path = paths[app.id];
  return path ? { fileIcon: path } : { source: Icon.SpeakerOn, tintColor: Color.SecondaryText };
}

// MARK: - The song

/** The app playing the song: by its identifier when SoundBar sends one, else by its name. */
export function songApp(song: Song | null | undefined, apps: AppSound[]): AppSound | undefined {
  if (!song) return undefined;
  return apps.find((app) => app.id === song.app_id) ?? apps.find((app) => app.name === song.app);
}

/** The song's cover, when SoundBar wrote one and it is still there. */
export function songCover(song: Song | null | undefined): Image.ImageLike | undefined {
  const path = song?.artwork_path;
  return path && existsSync(path) ? { source: path, mask: Image.Mask.RoundedRectangle } : undefined;
}

/** Seconds as a player writes them: 3:07, 1:02:45. */
export function clock(seconds: number): string {
  const whole = Math.max(0, Math.floor(seconds));
  const minutes = Math.floor((whole % 3600) / 60);
  const rest = String(whole % 60).padStart(2, "0");
  return whole >= 3600
    ? `${Math.floor(whole / 3600)}:${String(minutes).padStart(2, "0")}:${rest}`
    : `${minutes}:${rest}`;
}

// MARK: - Devices

/** A device's symbol by how it connects and what it is called. */
export function deviceSymbol(device: { name: string; connection: string }): Icon {
  const name = device.name.toLowerCase();
  if (device.connection === "group") return Icon.Layers;
  if (/airpods|headphone|buds|beats|earphone|headset/.test(name)) return Icon.Headphones;
  if (device.connection === "AirPlay") return Icon.Wifi;
  if (device.connection === "iPhone" || /iphone/.test(name)) return Icon.Mobile;
  if (/display|monitor|tv|hdmi/.test(name) || ["HDMI", "DisplayPort"].includes(device.connection)) return Icon.Monitor;
  if (/macbook|imac|mac mini|mac studio|built-in/.test(name) || device.connection === "built-in") return Icon.Desktop;
  if (device.connection === "Bluetooth") return Icon.Bluetooth;
  return Icon.Speaker;
}

/** The symbol, in SoundBar's orange for the device in use. */
export function deviceIcon(device: { name: string; connection: string }, inUse = false): Image.ImageLike {
  return { source: deviceSymbol(device), tintColor: inUse ? tint() : Color.SecondaryText };
}

/** How a device connects, in words for a row. */
export function connectionText(connection: string): string | undefined {
  if (connection === "built-in") return "Built-in";
  if (connection === "virtual") return "Virtual";
  if (connection === "other") return undefined;
  return connection;
}

// MARK: - Batteries

/** The parts of a battery that report a charge: each AirPod and the case, or the one figure. */
export function batteryParts(battery: Battery | null | undefined): { title: string; percent: number }[] {
  if (!battery) return [];
  const parts = [
    { title: "Left", percent: battery.left_percent },
    { title: "Right", percent: battery.right_percent },
    { title: "Case", percent: battery.case_percent },
  ].filter((part): part is { title: string; percent: number } => typeof part.percent === "number");
  if (parts.length) return parts;
  return typeof battery.percent === "number" ? [{ title: "Battery", percent: battery.percent }] : [];
}

/** The battery of headphones in a line: "L 80% · R 85% · Case 60%", or the one figure. */
export function batteryText(device: OutputDevice): string | undefined {
  const parts = batteryParts(device.battery);
  if (!parts.length) return undefined;
  if (parts.length === 1) return `${Math.round(parts[0].percent)}%`;
  return parts
    .map((part) => `${part.title === "Case" ? "Case" : part.title[0]} ${Math.round(part.percent)}%`)
    .join(" · ");
}

/** A charge's colour: plenty, getting short, nearly gone. */
export function chargeColor(value: number): Color {
  if (value <= 10) return Color.Red;
  if (value <= 20) return Color.Orange;
  return Color.Green;
}

/** The colour of the part of a battery with the least left, the case aside. */
export function batteryColor(device: OutputDevice): Color {
  const parts = batteryParts(device.battery);
  const worn = parts.filter((part) => part.title !== "Case");
  const all = worn.length ? worn : parts;
  return all.length ? chargeColor(Math.min(...all.map((part) => part.percent))) : Color.SecondaryText;
}
