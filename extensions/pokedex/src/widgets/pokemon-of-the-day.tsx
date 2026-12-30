import { ActionPanel, Widget } from "@raycast/api";
import {
  getPokemonImage,
  localeName,
  nationalDexNumber,
  typeColor,
} from "../utils";
import {
  getPokemonOfTheDay,
  language,
  OpenInPokedexAction,
} from "../utils/widget";

// One ring with the Pokémon inside, from the bundled Pokédex, so the card needs no request. Its stats are a click away
// in the Pokédex command.
export default function PokemonOfTheDay() {
  const pokemon = getPokemonOfTheDay(new Date());
  const name = localeName(pokemon, language);

  return (
    <Widget.Gauges
      isLoading={false}
      actions={
        <ActionPanel>
          <OpenInPokedexAction pokemon={pokemon} />
        </ActionPanel>
      }
    >
      <Widget.Gauges.Item
        // A ring with an icon shows its title only on hover: beside it, the reading sits on top and the subtitle under it.
        title={name}
        value={name}
        subtitle={`${nationalDexNumber(pokemon.id)} · ${pokemon.types.join(" / ")}`}
        fraction={1}
        color={typeColor[pokemon.types[0].toLowerCase()]}
        icon={getPokemonImage(pokemon.id)}
      />
      <Widget.EmptyState title="Pokémon of the Day" />
    </Widget.Gauges>
  );
}
