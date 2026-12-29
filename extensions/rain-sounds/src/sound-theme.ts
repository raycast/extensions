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
  "fire-wind": { source: Icon.Torch, tintColor: Color.Orange },
  outdoors: { source: Icon.Tree, tintColor: Sage },
  noise: { source: Icon.Waveform, tintColor: Slate },
  drones: { source: Icon.Moonrise, tintColor: Indigo },
  binaural: { source: Icon.Headphones, tintColor: Indigo },
  indoors: { source: Icon.MugSteam, tintColor: WarmBrown },
  spaces: { source: Icon.Building, tintColor: Slate },
  wildlife: { source: Icon.Bird, tintColor: Sage },
  "pets-farm": { source: Icon.Heart, tintColor: Color.Orange },
  city: { source: Icon.Car, tintColor: Slate },
  travel: { source: Icon.Train, tintColor: Indigo },
  "desk-home": { source: Icon.Keyboard, tintColor: Slate },
  tones: { source: Icon.Music, tintColor: Rose },
};

const soundIconMap: Record<string, Image> = {
  // Featured (built-in)
  rain: { source: Icon.CloudRain, tintColor: Color.Blue },
  fire: { source: Icon.Torch, tintColor: Color.Orange },

  // Rain & Storms
  "light-rain": { source: Icon.Raindrop, tintColor: Color.Blue },
  "heavy-rain": { source: Icon.CloudRain, tintColor: Color.Blue },
  thunder: { source: Icon.CloudLightning, tintColor: Amber },
  "rain-on-window": { source: Icon.Window, tintColor: Color.Blue },
  "rain-on-car-roof": { source: Icon.Car, tintColor: Color.Blue },
  "rain-on-umbrella": { source: Icon.Umbrella, tintColor: Indigo },
  "rain-on-tent": { source: Icon.House, tintColor: Teal },
  "rain-on-leaves": { source: Icon.Leaf, tintColor: Sage },

  // Water & Coast
  river: { source: Icon.Droplets, tintColor: Teal },
  waves: { source: Icon.Humidity, tintColor: Color.Blue },
  waterfall: { source: Icon.ArrowDownCircle, tintColor: Teal },
  droplets: { source: Icon.Raindrop, tintColor: Teal },
  underwater: { source: Icon.Bubble, tintColor: Color.Blue },
  sailboat: { source: Icon.Boat, tintColor: Teal },
  "rowing-boat": { source: Icon.Anchor, tintColor: Slate },

  // Fire & Wind
  campfire: { source: Icon.Torch, tintColor: Color.Orange },
  wind: { source: Icon.Wind, tintColor: Slate },
  "howling-wind": { source: Icon.Windsock, tintColor: Slate },
  "wind-in-trees": { source: Icon.Tree, tintColor: Sage },

  // Forest & Outdoors
  jungle: { source: Icon.Leaf, tintColor: Sage },
  "night-village": { source: Icon.Moon, tintColor: Indigo },
  "walk-in-snow": { source: Icon.Snowflake, tintColor: Slate },
  "walk-on-leaves": { source: Icon.Leaf, tintColor: Amber },
  "walk-on-gravel": { source: Icon.Footprints, tintColor: Slate },

  // Focus Noise
  "green-noise": { source: Icon.Waveform, tintColor: Sage },
  "velvet-noise": { source: Icon.Waveform, tintColor: Indigo },
  "blue-noise": { source: Icon.Waveform, tintColor: Color.Blue },
  "violet-noise": { source: Icon.Waveform, tintColor: Teal },
  "white-noise": { source: Icon.Waveform, tintColor: Slate },
  "pink-noise": { source: Icon.Waveform, tintColor: Rose },
  "brown-noise": { source: Icon.Waveform, tintColor: WarmBrown },

  // Drones & Atmosphere
  "deep-space": { source: Icon.Moon, tintColor: Indigo },
  "warm-drone": { source: Icon.Sun, tintColor: Amber },

  // Binaural Beats
  "binaural-delta": { source: Icon.Headphones, tintColor: Indigo },
  "binaural-theta": { source: Icon.Headphones, tintColor: Color.Blue },
  "binaural-alpha": { source: Icon.Headphones, tintColor: Teal },
  "binaural-beta": { source: Icon.Headphones, tintColor: Amber },
  "binaural-gamma": { source: Icon.Headphones, tintColor: Rose },

  // Cafes & Indoors
  cafe: { source: Icon.MugSteam, tintColor: WarmBrown },
  library: { source: Icon.Book, tintColor: WarmBrown },
  office: { source: Icon.Desktop, tintColor: Slate },
  restaurant: { source: Icon.Mug, tintColor: Color.Orange },
  "crowded-bar": { source: Icon.TwoPeople, tintColor: Amber },
  supermarket: { source: Icon.Cart, tintColor: Teal },
  "laundry-room": { source: Icon.RotateClockwise, tintColor: Color.Blue },

  // Ambient Spaces
  church: { source: Icon.Bell, tintColor: Slate },
  temple: { source: Icon.Sun, tintColor: Amber },
  airport: { source: Icon.AirplaneTakeoff, tintColor: Color.Blue },
  "subway-station": { source: Icon.Train, tintColor: Indigo },
  laboratory: { source: Icon.Gauge, tintColor: Teal },
  carousel: { source: Icon.Ticket, tintColor: Rose },
  "construction-site": { source: Icon.Hammer, tintColor: Amber },

  // Wildlife & Birds
  birds: { source: Icon.Bird, tintColor: Sage },
  seagulls: { source: Icon.Bird, tintColor: Slate },
  crows: { source: Icon.Bird, tintColor: Color.SecondaryText },
  woodpecker: { source: Icon.Hammer, tintColor: WarmBrown },
  owl: { source: Icon.Moonrise, tintColor: Indigo },
  wolf: { source: Icon.Moon, tintColor: Slate },
  frog: { source: Icon.Bubble, tintColor: Sage },
  crickets: { source: Icon.Bug, tintColor: Sage },
  beehive: { source: Icon.Sun, tintColor: Amber },
  whale: { source: Icon.Waveform, tintColor: Color.Blue },

  // Pets & Farm
  "cat-purring": { source: Icon.Heart, tintColor: Color.Orange },
  "dog-barking": { source: Icon.SpeechBubbleActive, tintColor: WarmBrown },
  "horse-gallop": { source: Icon.ChessPiece, tintColor: WarmBrown },
  chickens: { source: Icon.Bird, tintColor: Amber },
  cows: { source: Icon.Bell, tintColor: Color.Orange },
  sheep: { source: Icon.Cloud, tintColor: Slate },

  // City & Traffic
  highway: { source: Icon.Map, tintColor: Slate },
  road: { source: Icon.Compass, tintColor: Slate },
  traffic: { source: Icon.Lorry, tintColor: Amber },
  "busy-street": { source: Icon.TwoPeople, tintColor: Slate },
  crowd: { source: Icon.PersonLines, tintColor: Indigo },
  "ambulance-siren": { source: Icon.Megaphone, tintColor: Rose },
  fireworks: { source: Icon.Stars, tintColor: Amber },

  // Travel & Transit
  train: { source: Icon.Train, tintColor: Slate },
  "inside-a-train": { source: Icon.Train, tintColor: WarmBrown },
  airplane: { source: Icon.Airplane, tintColor: Color.Blue },
  submarine: { source: Icon.Anchor, tintColor: Teal },
  "windshield-wipers": { source: Icon.Car, tintColor: Color.Blue },

  // Desk & Home
  keyboard: { source: Icon.Keyboard, tintColor: Slate },
  typewriter: { source: Icon.Print, tintColor: Slate },
  paper: { source: Icon.BlankDocument, tintColor: Slate },
  clock: { source: Icon.Clock, tintColor: Teal },
  "ceiling-fan": { source: Icon.Switch, tintColor: Color.Blue },
  dryer: { source: Icon.Wind, tintColor: WarmBrown },
  "washing-machine": { source: Icon.CircleProgress50, tintColor: Color.Blue },
  "boiling-water": { source: Icon.Temperature, tintColor: Color.Orange },
  bubbles: { source: Icon.Bubble, tintColor: Teal },

  // Tones & Vintage
  "wind-chimes": { source: Icon.Bell, tintColor: Indigo },
  "singing-bowl": { source: Icon.Circle, tintColor: Amber },
  "vinyl-effect": { source: Icon.Cd, tintColor: WarmBrown },
  "slide-projector": { source: Icon.FilmStrip, tintColor: Slate },
  "tuning-radio": { source: Icon.Signal3, tintColor: Indigo },
  "morse-code": { source: Icon.Rss, tintColor: Amber },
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
