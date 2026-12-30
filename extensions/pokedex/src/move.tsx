import { Action, ActionPanel, Icon, List } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import json2md from "json2md";
import debounce from "lodash.debounce";
import groupBy from "lodash.groupby";
import { useCallback, useMemo, useState } from "react";
import { fetchMove, fetchMoves } from "./api";
import Descriptions from "./components/description";
import MoveMetadata from "./components/metadata/move";
import MoveLearnset from "./components/move_learnset";
import TypeDropdown from "./components/type_dropdown";
import { fixFlavorText, getLocalizedName, matchesSearch } from "./utils";
import { Move } from "./types";

// Prefer the effect text; newer moves often only have in-game flavor text.
const moveDescription = (move: Move) => {
  const effect = move.moveeffect?.moveeffecteffecttexts[0]?.short_effect;
  if (effect) {
    return effect.replace("$effect_chance", String(move.move_effect_chance));
  }

  const latest = [...(move.moveflavortexts || [])].sort(
    (a, b) => (b.version_group_id ?? 0) - (a.version_group_id ?? 0),
  )[0];

  return fixFlavorText(latest?.flavor_text) || "No description available.";
};

export default function PokeMoves(props: { arguments?: { search?: string } }) {
  const { search } = props.arguments || {};

  const { data: moves = [] } = usePromise(fetchMoves);

  const [type, setType] = useState<string>("all");
  const [selectedMoveId, setSelectedMoveId] = useState<number>(71);

  const { data: move, isLoading } = usePromise(fetchMove, [selectedMoveId]);

  const debouncedSelectionChange = useCallback(
    debounce((index: string | null) => {
      if (index) {
        setSelectedMoveId(parseInt(index));
      }
    }, 300),
    [],
  );

  const onSelectionChange = (index: string | null) => {
    debouncedSelectionChange(index);
  };

  const generations = useMemo(() => {
    let listing =
      type === "all" ? moves : moves.filter((m) => m.type.name === type);

    if (search) {
      listing = listing.filter((m) =>
        matchesSearch(search, m.name, getLocalizedName(m.movenames, m.name)),
      );
    }

    return groupBy(listing, "generation.generationnames.0.name");
  }, [moves, type, search]);

  return (
    <List
      throttle
      navigationTitle="Moves"
      isShowingDetail={true}
      searchBarAccessory={
        <TypeDropdown command="Move" onSelectType={setType} type="list" />
      }
      selectedItemId={String(selectedMoveId)}
      onSelectionChange={onSelectionChange}
      isLoading={isLoading}
    >
      {Object.entries(generations).map(([generation, moves]) => {
        return (
          <List.Section key={generation} title={generation}>
            {moves.map((m) => {
              const moveName = getLocalizedName(m.movenames, m.name);

              return (
                <List.Item
                  key={m.id}
                  id={m.id.toString()}
                  title={moveName}
                  icon={`moves/${m.movedamageclass.name || "status"}.svg`}
                  keywords={[m.name, moveName]}
                  detail={
                    !isLoading &&
                    move && (
                      <List.Item.Detail
                        markdown={json2md([
                          { h1: moveName },
                          { p: moveDescription(move) },
                        ])}
                        metadata={move && <MoveMetadata move={move} />}
                      />
                    )
                  }
                  actions={
                    move && (
                      <ActionPanel>
                        <ActionPanel.Section title="Information">
                          <Action.Push
                            title="Descriptions"
                            icon={Icon.List}
                            target={
                              <Descriptions
                                name={moveName}
                                entries={move.moveflavortexts}
                              />
                            }
                          />
                          {move.movenames.length > 0 && (
                            <Action.Push
                              title="Learnset"
                              icon={Icon.LightBulb}
                              target={
                                <MoveLearnset
                                  name={moveName}
                                  moves={move.pokemonmoves}
                                />
                              }
                            />
                          )}
                        </ActionPanel.Section>
                      </ActionPanel>
                    )
                  }
                />
              );
            })}
          </List.Section>
        );
      })}
    </List>
  );
}
