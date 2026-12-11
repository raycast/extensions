import { Action, ActionPanel, Color, Icon, Widget } from "@raycast/api";
import { useState } from "react";
import {
  getPokemonImage,
  localeName,
  nationalDexNumber,
  typeColor,
} from "../utils";
import {
  getRandomPokemon,
  language,
  OpenInPokedexAction,
} from "../utils/widget";

// One ring, with the Pokémon drawn inside it: a larger picture than a list tile's icon. The ring fills on the reveal.
export default function WhosThatPokemon() {
  const [pokemon, setPokemon] = useState(getRandomPokemon);
  const [revealed, setRevealed] = useState(false);

  const image = getPokemonImage(pokemon.id);
  const name = localeName(pokemon, language);
  const next = () => {
    setPokemon(getRandomPokemon());
    setRevealed(false);
  };

  return (
    <Widget.Gauges
      isLoading={false}
      actions={
        <ActionPanel>
          {revealed ? (
            <Action title="Next Pokémon" icon={Icon.Shuffle} onAction={next} />
          ) : (
            <Action
              title="Reveal"
              icon={Icon.Eye}
              onAction={() => setRevealed(true)}
            />
          )}
          {revealed && <OpenInPokedexAction pokemon={pokemon} />}
          {!revealed && (
            <Action title="Skip" icon={Icon.Forward} onAction={next} />
          )}
        </ActionPanel>
      }
    >
      <Widget.Gauges.Item
        // A ring with an icon shows its title only on hover: beside it, the reading sits on top and the subtitle under it.
        title={revealed ? name : "Who's That Pokémon?"}
        value={revealed ? name : "Who's That Pokémon?"}
        // Before the reveal, the generation is the only hint.
        subtitle={
          revealed
            ? `${nationalDexNumber(pokemon.id)} · ${pokemon.types.join(" / ")}`
            : pokemon.generation
        }
        fraction={revealed ? 1 : 0}
        color={
          revealed
            ? typeColor[pokemon.types[0].toLowerCase()]
            : Color.SecondaryText
        }
        // Tinting the artwork in one color leaves only its outline: the silhouette to guess from.
        icon={
          revealed ? image : { source: image, tintColor: Color.PrimaryText }
        }
      />
      <Widget.EmptyState title="Who's That Pokémon?" />
    </Widget.Gauges>
  );
}
