export type LocalLayeredSound = {
  kind: "local";
  id: string;
  label: string;
  description?: string;
  baseFile: string;
  effects?: string[];
  effectVolumeRatio?: number;
};

export type RemoteSound = {
  kind: "remote";
  id: string;
  label: string;
  description?: string;
  path: string;
};

export type Sound = LocalLayeredSound | RemoteSound;
export type Category = { id: string; title: string; sounds: Sound[] };

export const BASE_URL = "https://moodist.mvze.net";
export const RAIN_SOUND_ID = "rain";
export const FIRE_SOUND_ID = "fire";

export const categories: Category[] = [
  {
    id: "featured",
    title: "Featured",
    sounds: [
      {
        kind: "local",
        id: RAIN_SOUND_ID,
        label: "Rain",
        description: "Built-in rain loop with soft distant thunder and swells.",
        baseFile: "rain_base.wav",
        effects: ["rain_thunder_1.wav", "rain_thunder_2.wav", "rain_heavy.wav"],
        effectVolumeRatio: 0.62,
      },
      {
        kind: "local",
        id: FIRE_SOUND_ID,
        label: "Fire",
        description: "Built-in fireplace loop with warm crackles and gentle pops.",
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
        kind: "remote",
        id: "light-rain",
        label: "Light Rain",
        description: "Gentle, steady drizzle for quiet reading and focus.",
        path: "/sounds/rain/light-rain.mp3",
      },
      {
        kind: "remote",
        id: "heavy-rain",
        label: "Heavy Rain",
        description: "Full downpour that masks background distractions.",
        path: "/sounds/rain/heavy-rain.mp3",
      },
      {
        kind: "remote",
        id: "thunder",
        label: "Thunder",
        description: "Rolling distant thunder across an open sky.",
        path: "/sounds/rain/thunder.mp3",
      },
      {
        kind: "remote",
        id: "rain-on-window",
        label: "Rain on Window",
        description: "Soft droplets tapping steadily against glass panes.",
        path: "/sounds/rain/rain-on-window.mp3",
      },
      {
        kind: "remote",
        id: "rain-on-car-roof",
        label: "Rain on Car Roof",
        description: "Cozy patter of rain sheltered inside a parked car.",
        path: "/sounds/rain/rain-on-car-roof.mp3",
      },
      {
        kind: "remote",
        id: "rain-on-umbrella",
        label: "Rain on Umbrella",
        description: "Crisp raindrops drumming overhead on fabric.",
        path: "/sounds/rain/rain-on-umbrella.mp3",
      },
      {
        kind: "remote",
        id: "rain-on-tent",
        label: "Rain on Tent",
        description: "Warm outdoor rain heard from inside a canvas tent.",
        path: "/sounds/rain/rain-on-tent.mp3",
      },
      {
        kind: "remote",
        id: "rain-on-leaves",
        label: "Rain on Leaves",
        description: "Soft shower filtering down through forest foliage.",
        path: "/sounds/rain/rain-on-leaves.mp3",
      },
    ],
  },
  {
    id: "water",
    title: "Water & Coast",
    sounds: [
      {
        kind: "remote",
        id: "river",
        label: "River",
        description: "Calm flowing stream moving smoothly over stones.",
        path: "/sounds/nature/river.mp3",
      },
      {
        kind: "remote",
        id: "waves",
        label: "Waves",
        description: "Rhythmic ocean surf rolling gently along the shore.",
        path: "/sounds/nature/waves.mp3",
      },
      {
        kind: "remote",
        id: "waterfall",
        label: "Waterfall",
        description: "Continuous rushing cascade for steady sound masking.",
        path: "/sounds/nature/waterfall.mp3",
      },
      {
        kind: "remote",
        id: "droplets",
        label: "Droplets",
        description: "Sparse, echoing water drops for serene calm.",
        path: "/sounds/nature/droplets.mp3",
      },
      {
        kind: "remote",
        id: "underwater",
        label: "Underwater",
        description: "Muffled deep-water ambience that softens sharp noise.",
        path: "/sounds/places/underwater.mp3",
      },
      { kind: "remote", id: "sailboat", label: "Sailboat", path: "/sounds/transport/sailboat.mp3" },
      { kind: "remote", id: "rowing-boat", label: "Rowing Boat", path: "/sounds/transport/rowing-boat.mp3" },
    ],
  },
  {
    id: "fire-wind",
    title: "Fire & Wind",
    sounds: [
      {
        kind: "remote",
        id: "campfire",
        label: "Campfire",
        description: "Crackling outdoor wood fire beneath the evening air.",
        path: "/sounds/nature/campfire.mp3",
      },
      {
        kind: "remote",
        id: "wind",
        label: "Wind",
        description: "Open breeze drifting steadily across wide ground.",
        path: "/sounds/nature/wind.mp3",
      },
      { kind: "remote", id: "howling-wind", label: "Howling Wind", path: "/sounds/nature/howling-wind.mp3" },
      {
        kind: "remote",
        id: "wind-in-trees",
        label: "Wind in Trees",
        description: "Soft air rustling through tall woodland branches.",
        path: "/sounds/nature/wind-in-trees.mp3",
      },
    ],
  },
  {
    id: "outdoors",
    title: "Forest & Outdoors",
    sounds: [
      { kind: "remote", id: "jungle", label: "Jungle", path: "/sounds/nature/jungle.mp3" },
      { kind: "remote", id: "night-village", label: "Night Village", path: "/sounds/places/night-village.mp3" },
      { kind: "remote", id: "walk-in-snow", label: "Walk in Snow", path: "/sounds/nature/walk-in-snow.mp3" },
      { kind: "remote", id: "walk-on-leaves", label: "Walk on Leaves", path: "/sounds/nature/walk-on-leaves.mp3" },
      { kind: "remote", id: "walk-on-gravel", label: "Walk on Gravel", path: "/sounds/nature/walk-on-gravel.mp3" },
    ],
  },
  {
    id: "noise",
    title: "Focus Noise",
    sounds: [
      {
        kind: "local",
        id: "green-noise",
        label: "Green Noise",
        description: "Balanced mid-band focus noise modeled on nature tones.",
        baseFile: "green_noise.mp3",
      },
      {
        kind: "local",
        id: "velvet-noise",
        label: "Velvet Noise",
        description: "Extra-warm low-pass rumble, softer than brown noise.",
        baseFile: "velvet_noise.mp3",
      },
      {
        kind: "local",
        id: "blue-noise",
        label: "Blue Noise",
        description: "Airy upper-mid shimmer for crisp background masking.",
        baseFile: "blue_noise.mp3",
      },
      {
        kind: "local",
        id: "violet-noise",
        label: "Violet Noise",
        description: "Softened high-frequency hiss tailored for bright masking.",
        baseFile: "violet_noise.mp3",
      },
      {
        kind: "remote",
        id: "white-noise",
        label: "White Noise",
        description: "Even full-spectrum noise to block sudden sounds.",
        path: "/sounds/noise/white-noise.wav",
      },
      {
        kind: "remote",
        id: "pink-noise",
        label: "Pink Noise",
        description: "Warmer, deeper spectrum ideal for sleep and concentration.",
        path: "/sounds/noise/pink-noise.wav",
      },
      {
        kind: "remote",
        id: "brown-noise",
        label: "Brown Noise",
        description: "Rich low-frequency hum reminiscent of distant surf.",
        path: "/sounds/noise/brown-noise.wav",
      },
    ],
  },
  {
    id: "drones",
    title: "Drones & Atmosphere",
    sounds: [
      {
        kind: "local",
        id: "deep-space",
        label: "Deep Space",
        description: "Slow, drifting sub-bass harmonic drone for deep immersion.",
        baseFile: "deep_space.mp3",
      },
      {
        kind: "local",
        id: "warm-drone",
        label: "Warm Drone (432 Hz)",
        description: "Soft detuned harmonic pad tuned for calm and meditation.",
        baseFile: "warm_drone.mp3",
      },
    ],
  },
  {
    id: "binaural",
    title: "Binaural Beats",
    sounds: [
      {
        kind: "remote",
        id: "binaural-delta",
        label: "Delta",
        description: "Deep restorative frequency best experienced with headphones.",
        path: "/sounds/binaural/binaural-delta.wav",
      },
      {
        kind: "remote",
        id: "binaural-theta",
        label: "Theta",
        description: "Calm meditative wave for relaxation and creative drift.",
        path: "/sounds/binaural/binaural-theta.wav",
      },
      {
        kind: "remote",
        id: "binaural-alpha",
        label: "Alpha",
        description: "Light relaxed-focus tone for studying and reading.",
        path: "/sounds/binaural/binaural-alpha.wav",
      },
      {
        kind: "remote",
        id: "binaural-beta",
        label: "Beta",
        description: "Alert steady frequency suited for active problem solving.",
        path: "/sounds/binaural/binaural-beta.wav",
      },
      {
        kind: "remote",
        id: "binaural-gamma",
        label: "Gamma",
        description: "High-clarity pulse for peak concentration sessions.",
        path: "/sounds/binaural/binaural-gamma.wav",
      },
    ],
  },
  {
    id: "indoors",
    title: "Cafes & Indoors",
    sounds: [
      {
        kind: "remote",
        id: "cafe",
        label: "Cafe",
        description: "Soft coffeehouse murmur and clinking cups in the distance.",
        path: "/sounds/places/cafe.mp3",
      },
      {
        kind: "remote",
        id: "library",
        label: "Library",
        description: "Quiet room tone with subtle page turns and calm air.",
        path: "/sounds/places/library.mp3",
      },
      { kind: "remote", id: "office", label: "Office", path: "/sounds/places/office.mp3" },
      { kind: "remote", id: "restaurant", label: "Restaurant", path: "/sounds/places/restaurant.mp3" },
      { kind: "remote", id: "crowded-bar", label: "Crowded Bar", path: "/sounds/places/crowded-bar.mp3" },
      { kind: "remote", id: "supermarket", label: "Supermarket", path: "/sounds/places/supermarket.mp3" },
      { kind: "remote", id: "laundry-room", label: "Laundry Room", path: "/sounds/places/laundry-room.mp3" },
    ],
  },
  {
    id: "spaces",
    title: "Ambient Spaces",
    sounds: [
      { kind: "remote", id: "church", label: "Church", path: "/sounds/places/church.mp3" },
      { kind: "remote", id: "temple", label: "Temple", path: "/sounds/places/temple.mp3" },
      { kind: "remote", id: "airport", label: "Airport", path: "/sounds/places/airport.mp3" },
      { kind: "remote", id: "subway-station", label: "Subway Station", path: "/sounds/places/subway-station.mp3" },
      { kind: "remote", id: "laboratory", label: "Laboratory", path: "/sounds/places/laboratory.mp3" },
      { kind: "remote", id: "carousel", label: "Carousel", path: "/sounds/places/carousel.mp3" },
      {
        kind: "remote",
        id: "construction-site",
        label: "Construction Site",
        path: "/sounds/places/construction-site.mp3",
      },
    ],
  },
  {
    id: "wildlife",
    title: "Wildlife & Birds",
    sounds: [
      { kind: "remote", id: "birds", label: "Birds", path: "/sounds/animals/birds.mp3" },
      { kind: "remote", id: "seagulls", label: "Seagulls", path: "/sounds/animals/seagulls.mp3" },
      { kind: "remote", id: "crows", label: "Crows", path: "/sounds/animals/crows.mp3" },
      { kind: "remote", id: "woodpecker", label: "Woodpecker", path: "/sounds/animals/woodpecker.mp3" },
      { kind: "remote", id: "owl", label: "Owl", path: "/sounds/animals/owl.mp3" },
      { kind: "remote", id: "wolf", label: "Wolf", path: "/sounds/animals/wolf.mp3" },
      { kind: "remote", id: "frog", label: "Frog", path: "/sounds/animals/frog.mp3" },
      { kind: "remote", id: "crickets", label: "Crickets", path: "/sounds/animals/crickets.mp3" },
      { kind: "remote", id: "beehive", label: "Beehive", path: "/sounds/animals/beehive.mp3" },
      { kind: "remote", id: "whale", label: "Whale", path: "/sounds/animals/whale.mp3" },
    ],
  },
  {
    id: "pets-farm",
    title: "Pets & Farm",
    sounds: [
      { kind: "remote", id: "cat-purring", label: "Cat Purring", path: "/sounds/animals/cat-purring.mp3" },
      { kind: "remote", id: "dog-barking", label: "Dog Barking", path: "/sounds/animals/dog-barking.mp3" },
      { kind: "remote", id: "horse-gallop", label: "Horse Gallop", path: "/sounds/animals/horse-gallop.mp3" },
      { kind: "remote", id: "chickens", label: "Chickens", path: "/sounds/animals/chickens.mp3" },
      { kind: "remote", id: "cows", label: "Cows", path: "/sounds/animals/cows.mp3" },
      { kind: "remote", id: "sheep", label: "Sheep", path: "/sounds/animals/sheep.mp3" },
    ],
  },
  {
    id: "city",
    title: "City & Traffic",
    sounds: [
      { kind: "remote", id: "highway", label: "Highway", path: "/sounds/urban/highway.mp3" },
      { kind: "remote", id: "road", label: "Road", path: "/sounds/urban/road.mp3" },
      { kind: "remote", id: "traffic", label: "Traffic", path: "/sounds/urban/traffic.mp3" },
      { kind: "remote", id: "busy-street", label: "Busy Street", path: "/sounds/urban/busy-street.mp3" },
      { kind: "remote", id: "crowd", label: "Crowd", path: "/sounds/urban/crowd.mp3" },
      { kind: "remote", id: "ambulance-siren", label: "Ambulance Siren", path: "/sounds/urban/ambulance-siren.mp3" },
      { kind: "remote", id: "fireworks", label: "Fireworks", path: "/sounds/urban/fireworks.mp3" },
    ],
  },
  {
    id: "travel",
    title: "Travel & Transit",
    sounds: [
      { kind: "remote", id: "train", label: "Train", path: "/sounds/transport/train.mp3" },
      { kind: "remote", id: "inside-a-train", label: "Inside a Train", path: "/sounds/transport/inside-a-train.mp3" },
      { kind: "remote", id: "airplane", label: "Airplane", path: "/sounds/transport/airplane.mp3" },
      { kind: "remote", id: "submarine", label: "Submarine", path: "/sounds/transport/submarine.mp3" },
      {
        kind: "remote",
        id: "windshield-wipers",
        label: "Windshield Wipers",
        path: "/sounds/things/windshield-wipers.mp3",
      },
    ],
  },
  {
    id: "desk-home",
    title: "Desk & Home",
    sounds: [
      { kind: "remote", id: "keyboard", label: "Keyboard", path: "/sounds/things/keyboard.mp3" },
      { kind: "remote", id: "typewriter", label: "Typewriter", path: "/sounds/things/typewriter.mp3" },
      { kind: "remote", id: "paper", label: "Paper", path: "/sounds/things/paper.mp3" },
      { kind: "remote", id: "clock", label: "Clock", path: "/sounds/things/clock.mp3" },
      { kind: "remote", id: "ceiling-fan", label: "Ceiling Fan", path: "/sounds/things/ceiling-fan.mp3" },
      { kind: "remote", id: "dryer", label: "Dryer", path: "/sounds/things/dryer.mp3" },
      { kind: "remote", id: "washing-machine", label: "Washing Machine", path: "/sounds/things/washing-machine.mp3" },
      { kind: "remote", id: "boiling-water", label: "Boiling Water", path: "/sounds/things/boiling-water.mp3" },
      { kind: "remote", id: "bubbles", label: "Bubbles", path: "/sounds/things/bubbles.mp3" },
    ],
  },
  {
    id: "tones",
    title: "Tones & Vintage",
    sounds: [
      { kind: "remote", id: "wind-chimes", label: "Wind Chimes", path: "/sounds/things/wind-chimes.mp3" },
      { kind: "remote", id: "singing-bowl", label: "Singing Bowl", path: "/sounds/things/singing-bowl.mp3" },
      { kind: "remote", id: "vinyl-effect", label: "Vinyl Effect", path: "/sounds/things/vinyl-effect.mp3" },
      { kind: "remote", id: "slide-projector", label: "Slide Projector", path: "/sounds/things/slide-projector.mp3" },
      { kind: "remote", id: "tuning-radio", label: "Tuning Radio", path: "/sounds/things/tuning-radio.mp3" },
      { kind: "remote", id: "morse-code", label: "Morse Code", path: "/sounds/things/morse-code.mp3" },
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
