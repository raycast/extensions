import {
  Action,
  getPreferenceValues,
  Icon,
  launchCommand,
  LaunchType,
} from "@raycast/api";
import pokedexData from "../statics/pokedex.json";

export interface DexEntry {
  id: number;
  name: string;
  types: string[];
  generation: string;
  localization: Record<string, string>;
}

export const pokedex = pokedexData as DexEntry[];

export const { language } = getPreferenceValues<Preferences>();

const DAY_MS = 24 * 60 * 60 * 1000;
// Coprime with the dex size, so stepping by it visits every Pokémon before repeating, in an order that jumps around.
const DAILY_STEP = 617;

// The same Pokémon for everyone on a given local day, changing at midnight.
export const getPokemonOfTheDay = (date: Date): DexEntry => {
  const day = Math.floor(
    Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) / DAY_MS,
  );

  return pokedex[(day * DAILY_STEP) % pokedex.length];
};

export const getRandomPokemon = (): DexEntry =>
  pokedex[Math.floor(Math.random() * pokedex.length)];

// Widgets can't push views, so this opens the Pokédex command searched to the Pokémon's number.
export const OpenInPokedexAction = (props: { pokemon: DexEntry }) => (
  <Action
    title="Open in Pokédex"
    icon={Icon.Book}
    onAction={() =>
      launchCommand({
        name: "pokemon",
        type: LaunchType.UserInitiated,
        arguments: { search: String(props.pokemon.id) },
      })
    }
  />
);
