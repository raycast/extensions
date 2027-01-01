import { Color, Icon, Image } from "@raycast/api";

const Teal: Image["tintColor"] = { light: "#0d9488", dark: "#2dd4bf" };
const Slate: Image["tintColor"] = { light: "#64748b", dark: "#94a3b8" };
const Amber: Image["tintColor"] = { light: "#d97706", dark: "#fbbf24" };
const Indigo: Image["tintColor"] = { light: "#4f46e5", dark: "#818cf8" };
const Rose: Image["tintColor"] = { light: "#e11d48", dark: "#fb7185" };
const Sage: Image["tintColor"] = { light: "#15803d", dark: "#4ade80" };
const WarmBrown: Image["tintColor"] = { light: "#92400e", dark: "#d97706" };

export const categoryIcons: Record<string, Image> = {
  featured: { source: Icon.Stars, tintColor: Amber },
  rain: { source: Icon.CloudRain, tintColor: Color.Blue },
  water: { source: Icon.Droplets, tintColor: Teal },
  nature: { source: Icon.Tree, tintColor: Sage },
  places: { source: Icon.MugSteam, tintColor: WarmBrown },
  desk: { source: Icon.Keyboard, tintColor: Slate },
  noise: { source: Icon.Waveform, tintColor: Slate },
  drones: { source: Icon.Headphones, tintColor: Indigo },
};

const soundIconMap: Record<string, Image> = {
  // Featured
  rain: { source: Icon.CloudRain, tintColor: Color.Blue },
  fire: { source: Icon.Torch, tintColor: Color.Orange },

  // Rain & Storms
  "window-rain": { source: Icon.Window, tintColor: Color.Blue },
  "rain-thunder": { source: Icon.CloudLightning, tintColor: Amber },
  "veranda-rain": { source: Icon.House, tintColor: Teal },
  "gentle-rain": { source: Icon.Raindrop, tintColor: Color.Blue },
  "market-rain": { source: Icon.Umbrella, tintColor: Indigo },

  // Water & Coast
  "ocean-surf": { source: Icon.Humidity, tintColor: Color.Blue },
  "mountain-stream": { source: Icon.Droplets, tintColor: Teal },
  "water-trickle": { source: Icon.Raindrop, tintColor: Teal },
  "shallow-river": { source: Icon.ArrowDownCircle, tintColor: Teal },

  // Nature & Wildlife
  rainforest: { source: Icon.Leaf, tintColor: Sage },
  "campfire-crackle": { source: Icon.Torch, tintColor: Color.Orange },
  songbirds: { source: Icon.Bird, tintColor: Sage },
  "summer-cicadas": { source: Icon.Bug, tintColor: Amber },
  "greek-cicadas": { source: Icon.Sun, tintColor: Amber },

  // Places & Transit
  cafe: { source: Icon.MugSteam, tintColor: WarmBrown },
  "train-ride": { source: Icon.Train, tintColor: Indigo },
  "steam-train": { source: Icon.Train, tintColor: WarmBrown },
  "city-street": { source: Icon.Building, tintColor: Slate },
  "city-evening": { source: Icon.Moon, tintColor: Indigo },

  // Desk & Home
  keyboard: { source: Icon.Keyboard, tintColor: Slate },
  "kitchen-clock": { source: Icon.Clock, tintColor: Teal },
  "appliance-hum": { source: Icon.Switch, tintColor: Color.Blue },

  // Focus Noise
  "green-noise": { source: Icon.Waveform, tintColor: Sage },
  "velvet-noise": { source: Icon.Waveform, tintColor: Indigo },
  "brown-noise": { source: Icon.Waveform, tintColor: WarmBrown },
  "pink-noise": { source: Icon.Waveform, tintColor: Rose },
  "white-noise": { source: Icon.Waveform, tintColor: Slate },
  "blue-noise": { source: Icon.Waveform, tintColor: Color.Blue },
  "violet-noise": { source: Icon.Waveform, tintColor: Teal },

  // Drones & Binaural
  "deep-space": { source: Icon.Moonrise, tintColor: Indigo },
  "warm-drone": { source: Icon.Sun, tintColor: Amber },
  "binaural-alpha": { source: Icon.Headphones, tintColor: Teal },
  "binaural-theta": { source: Icon.Headphones, tintColor: Indigo },
};

export function getSoundIcon(id: string): Image {
  return soundIconMap[id] ?? { source: Icon.Music, tintColor: Slate };
}

export function getCategoryIcon(id: string): Image {
  return categoryIcons[id] ?? { source: Icon.Music, tintColor: Slate };
}

export function volumeBar(volume: number, width = 10): string {
  const clamped = Math.max(0, Math.min(1, volume));
  const filled = Math.round(clamped * width);
  return `${"▰".repeat(filled)}${"▱".repeat(width - filled)}`;
}
