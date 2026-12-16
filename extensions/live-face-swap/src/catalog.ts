export const effects = {
  "face-swap": {
    title: "Face Swap",
    path: "/",
    anchor: "live-face-swap",
    terms: "portrait avatar face webcam",
  },
  restyle: {
    title: "Restyle",
    path: "/live-restyle",
    anchor: "restyle-tool",
    terms: "style filter art video",
  },
  "try-on": {
    title: "Try-On",
    path: "/live-try-on",
    anchor: "try-on-tool",
    terms: "try on clothing clothes outfit fashion",
  },
};
export type Effect = keyof typeof effects;

export type Preset = {
  id: string;
  effect: Effect;
  name: string;
  description: string;
  keywords: string;
};

function preset(effect: Effect, id: string, name: string, description: string, keywords: string): Preset {
  return { effect, id, name, description, keywords };
}

export const presets: Preset[] = [
  preset("face-swap", "portrait-en-roux", "Roux", "Fox in a scarf", "animal red orange furry mascot"),
  preset(
    "face-swap",
    "portrait-en-orbit",
    "Orbit",
    "Jellyfish",
    "animal purple violet lavender headphones streamer mascot",
  ),
  preset("face-swap", "portrait-en-pip", "Pip", "Lemon", "yellow fruit headphones streamer mascot"),
  preset(
    "face-swap",
    "portrait-en-mochi",
    "Mochi",
    "Axolotl",
    "animal pink green mint headphones hoodie streamer mascot",
  ),
  preset(
    "face-swap",
    "portrait-en-pixel",
    "Pixel",
    "Robot",
    "teal gold retro bot headphones streamer mascot",
  ),
  preset(
    "face-swap",
    "portrait-en-bram",
    "Bram",
    "Bumblebee",
    "animal yellow black bee headphones streamer mascot",
  ),
  preset("face-swap", "portrait-ja-sora", "Sora", "Violet hair", "anime purple headphones streamer"),
  preset("face-swap", "portrait-ja-ren", "Ren", "Teal jacket", "anime brown hair"),
  preset("face-swap", "portrait-ja-yuzu", "Yuzu", "Flower clip", "anime brown hair yellow"),
  preset("face-swap", "portrait-pt-dani", "Dani", "Teal top", "people human realistic curly hair"),
  preset("face-swap", "portrait-de-malik", "Malik", "Gray shirt", "people human realistic glasses"),
  preset(
    "face-swap",
    "portrait-ru-vera",
    "Vera",
    "Burgundy knit",
    "people human realistic glasses silver hair",
  ),
  preset("restyle", "restyle-en-halftone", "Halftone Comic", "Pop art", "retro illustration dots print"),
  preset("restyle", "restyle-en-clay-club", "Clay Studio", "Stop motion", "3d model miniature animation"),
  preset("restyle", "restyle-en-neon-arcade", "Neon Arcade", "Synthwave", "retro pink blue games cyberpunk"),
  preset("restyle", "restyle-en-noir", "Midnight Noir", "Monochrome", "black white cinema vintage film bw"),
  preset("restyle", "restyle-en-paper-stage", "Paper Stage", "Cut paper", "theater theatre layers craft"),
  preset(
    "restyle",
    "restyle-en-trail-paint",
    "Trail Gouache",
    "Landscape",
    "painting nature outdoor watercolor",
  ),
  preset("try-on", "try-on-en-varsity", "Varsity Jacket", "College", "casual navy sport baseball"),
  preset("try-on", "try-on-en-denim", "Indigo Denim", "Casual", "jacket jeans blue street"),
  preset("try-on", "try-on-en-track", "Track Club", "Sportswear", "blue sport tracksuit running"),
  preset("try-on", "try-on-en-studio", "Studio Blazer", "Formal", "green jacket suit business office"),
  preset("try-on", "try-on-en-trail", "Trail Shell", "Outdoor", "hiking rain green yellow jacket hood"),
  preset("try-on", "try-on-en-motorsport", "Pit Crew", "Motorsport", "sport racing red white jacket"),
];

export function workspaceURL({ effect, id }: Preset) {
  const { path, anchor } = effects[effect];
  const url = new URL(path, "https://live-face-swap.net");
  url.searchParams.set("resumeLive", [effect, "standard", id].join(":"));
  url.hash = anchor;
  return url.href;
}

function normalize(value: string) {
  return value.toLowerCase().replace(/[-_]+/g, " ").trim();
}

export function search(query: string, items = presets) {
  const words = normalize(query).split(/\s+/);
  return items.filter(({ name, effect, description, keywords }) => {
    const { title, terms } = effects[effect];
    const text = normalize([name, title, terms, description, keywords].join(" "));
    return words.every((word) => text.includes(word));
  });
}

export function byIds(ids: string[]) {
  const selected = new Set(ids);
  const known = presets.filter((item) => selected.has(item.id));
  return known.sort((a, b) => ids.indexOf(a.id) - ids.indexOf(b.id));
}

export function remember(ids: string[], id: string) {
  return [id, ...ids.filter((entry) => entry !== id)].slice(0, 12);
}

export function toggle(ids: string[], id: string) {
  return ids.includes(id) ? ids.filter((entry) => entry !== id) : [id, ...ids];
}
