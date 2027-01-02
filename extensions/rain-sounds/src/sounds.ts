export type Sound = {
  id: string;
  label: string;
  description: string;
  baseFile: string;
  effects?: string[];
  effectVolumeRatio?: number;
};

export type Category = { id: string; title: string; sounds: Sound[] };

export const RAIN_SOUND_ID = "rain";
export const FIRE_SOUND_ID = "fire";

export const categories: Category[] = [
  {
    id: "featured",
    title: "Featured",
    sounds: [
      {
        id: RAIN_SOUND_ID,
        label: "Rain",
        description: "Layered rain loop with soft distant thunder and heavy rain swells.",
        baseFile: "rain_base.wav",
        effects: ["rain_thunder_1.wav", "rain_thunder_2.wav", "rain_heavy.wav"],
        effectVolumeRatio: 0.62,
      },
      {
        id: FIRE_SOUND_ID,
        label: "Fire",
        description: "Layered fireplace loop with warm crackles and gentle pops.",
        baseFile: "fire_base.wav",
        effects: ["fire_crackle_1.wav", "fire_crackle_2.wav", "fire_pop.wav"],
        effectVolumeRatio: 0.62,
      },
    ],
  },
  {
    id: "rain",
    title: "Rain & Storms",
    sounds: [
      {
        id: "window-rain",
        label: "Window Rain",
        description: "Soft raindrops tapping steadily against glass window panes.",
        baseFile: "window_rain.mp3",
      },
      {
        id: "rain-thunder",
        label: "Rain & Thunder",
        description: "Steady outdoor rainfall accompanied by rolling thunder.",
        baseFile: "rain_thunder.mp3",
      },
      {
        id: "veranda-rain",
        label: "Veranda Rain",
        description: "Warm rain falling onto a sheltered porch and roof.",
        baseFile: "veranda_rain.mp3",
      },
      {
        id: "gentle-rain",
        label: "Gentle Rain",
        description: "Light, even shower ideal for reading and quiet focus.",
        baseFile: "gentle_rain.mp3",
      },
      {
        id: "market-rain",
        label: "Market Rain",
        description: "Raindrops falling across a calm open-air market.",
        baseFile: "market_rain.mp3",
      },
    ],
  },
  {
    id: "water",
    title: "Water & Coast",
    sounds: [
      {
        id: "ocean-surf",
        label: "Ocean Surf",
        description: "Slow, rolling stereo waves drifting gently along the shore.",
        baseFile: "ocean_surf.mp3",
      },
      {
        id: "mountain-stream",
        label: "Mountain Stream",
        description: "Close-up rushing stream water flowing over smooth rocks.",
        baseFile: "mountain_stream.mp3",
      },
      {
        id: "water-trickle",
        label: "Water Trickle",
        description: "Delicate, soothing trickle of clear running water.",
        baseFile: "water_trickle.mp3",
      },
      {
        id: "shallow-river",
        label: "Shallow River",
        description: "Light brook rippling softly across a stony riverbed.",
        baseFile: "shallow_river.mp3",
      },
    ],
  },
  {
    id: "nature",
    title: "Nature & Wildlife",
    sounds: [
      {
        id: "rainforest",
        label: "Rainforest Walk",
        description: "Lush outdoor ambience recorded deep inside a rainforest.",
        baseFile: "rainforest.mp3",
      },
      {
        id: "campfire-crackle",
        label: "Campfire Crackle",
        description: "Crisp outdoor wood fire crackling softly beneath open air.",
        baseFile: "campfire_crackle.mp3",
      },
      {
        id: "songbirds",
        label: "Songbirds",
        description: "Gentle black-capped chickadee calls in quiet woodland.",
        baseFile: "songbirds.mp3",
      },
      {
        id: "summer-cicadas",
        label: "Summer Cicadas",
        description: "Warm afternoon hum of cicadas drifting across trees.",
        baseFile: "summer_cicadas.mp3",
      },
      {
        id: "greek-cicadas",
        label: "Mediterranean Cicadas",
        description: "Sunlit chorus of cicadas recorded in Greece.",
        baseFile: "greek_cicadas.mp3",
      },
    ],
  },
  {
    id: "places",
    title: "Places & Transit",
    sounds: [
      {
        id: "cafe",
        label: "Cafe Ambience",
        description: "Soft coffeehouse murmur and background room tone.",
        baseFile: "cafe.mp3",
      },
      {
        id: "train-ride",
        label: "Train Ride",
        description: "Steady rhythmic motion from inside a passenger train.",
        baseFile: "train_ride.mp3",
      },
      {
        id: "steam-train",
        label: "Steam Train",
        description: "Classic steam locomotive ambience rolling along the tracks.",
        baseFile: "steam_train.mp3",
      },
      {
        id: "city-street",
        label: "Sunday Street",
        description: "Calm daytime city street atmosphere in the distance.",
        baseFile: "city_street.mp3",
      },
      {
        id: "city-evening",
        label: "City Evening",
        description: "Soft urban background murmur on a quiet evening.",
        baseFile: "city_evening.mp3",
      },
    ],
  },
  {
    id: "desk",
    title: "Desk & Home",
    sounds: [
      {
        id: "keyboard",
        label: "Keyboard Typing",
        description: "Rhythmic mechanical typing clicks for study companionship.",
        baseFile: "keyboard.mp3",
      },
      {
        id: "kitchen-clock",
        label: "Kitchen Clock",
        description: "Steady, comforting analog clock tick in a quiet room.",
        baseFile: "kitchen_clock.mp3",
      },
      {
        id: "appliance-hum",
        label: "Warm Hum",
        description: "Continuous low appliance drone for steady sound masking.",
        baseFile: "appliance_hum.mp3",
      },
    ],
  },
  {
    id: "noise",
    title: "Focus Noise",
    sounds: [
      {
        id: "green-noise",
        label: "Green Noise",
        description: "Balanced mid-band focus noise modeled on natural tones.",
        baseFile: "green_noise.mp3",
      },
      {
        id: "velvet-noise",
        label: "Velvet Noise",
        description: "Extra-warm low-pass rumble, softer than brown noise.",
        baseFile: "velvet_noise.mp3",
      },
      {
        id: "brown-noise",
        label: "Brown Noise",
        description: "Rich low-frequency hum reminiscent of distant surf.",
        baseFile: "brown_noise.mp3",
      },
      {
        id: "pink-noise",
        label: "Pink Noise",
        description: "Balanced warm spectrum suited for reading and calm focus.",
        baseFile: "pink_noise.mp3",
      },
      {
        id: "white-noise",
        label: "White Noise",
        description: "Even full-spectrum static for blocking sudden distractions.",
        baseFile: "white_noise.mp3",
      },
      {
        id: "blue-noise",
        label: "Blue Noise",
        description: "Airy upper-mid shimmer for crisp background masking.",
        baseFile: "blue_noise.mp3",
      },
      {
        id: "violet-noise",
        label: "Violet Noise",
        description: "Softened high-frequency hiss tailored for bright masking.",
        baseFile: "violet_noise.mp3",
      },
    ],
  },
  {
    id: "drones",
    title: "Drones & Binaural",
    sounds: [
      {
        id: "deep-space",
        label: "Deep Space",
        description: "Slow drifting sub-bass harmonic drone for deep immersion.",
        baseFile: "deep_space.mp3",
      },
      {
        id: "warm-drone",
        label: "Warm Drone (432 Hz)",
        description: "Soft detuned harmonic pad tuned for calm and meditation.",
        baseFile: "warm_drone.mp3",
      },
      {
        id: "binaural-alpha",
        label: "Alpha Focus (10 Hz)",
        description: "Stereo binaural beat (200 / 210 Hz) for relaxed focus with headphones.",
        baseFile: "binaural_alpha.mp3",
      },
      {
        id: "binaural-theta",
        label: "Theta Calm (6 Hz)",
        description: "Stereo binaural beat (180 / 186 Hz) for quiet meditation with headphones.",
        baseFile: "binaural_theta.mp3",
      },
    ],
  },
];

export const allSounds: Sound[] = categories.flatMap((c) => c.sounds);

export function findSound(id: string): Sound | undefined {
  return allSounds.find((s) => s.id === id);
}

export function findCategoryForSound(id: string): Category | undefined {
  return categories.find((c) => c.sounds.some((s) => s.id === id));
}
