import { Grid, List } from "@raycast/api";
import { currentSeasonYear } from "../utils";

const startYear = 2023;
// The season under way: from January to June it's still the one that started the year before.
const endYear = currentSeasonYear();

const seasons: { season: number; title: string }[] = [];

for (let season = endYear; season >= startYear; season--) {
  const title = `${season}/${season + 1}`;

  seasons.push({ season, title });
}

const competitions = [
  {
    title: "Ligue 1 McDonald's",
    value: "1",
    icon: "ligue1.png",
  },
  {
    title: "Ligue 2 BKT",
    value: "4",
    icon: "ligue2.png",
  },
];

export { seasons };

export default function CompetitionDropdown(props: {
  type?: string;
  selected: string;
  onSelect: React.Dispatch<React.SetStateAction<string>>;
}) {
  const DropdownComponent =
    props.type === "grid" ? Grid.Dropdown : List.Dropdown;

  return (
    <DropdownComponent
      tooltip="Filter by Competition"
      value={props.selected}
      onChange={props.onSelect}
    >
      {seasons.map((season) => {
        return (
          <DropdownComponent.Section title={season.title} key={season.season}>
            {competitions.map((competition) => {
              return (
                <DropdownComponent.Item
                  key={`${season.season}_${competition.value}`}
                  value={`${season.season}_${competition.value}`}
                  title={`${competition.title} ${season.title}`}
                  icon={competition.icon}
                />
              );
            })}
          </DropdownComponent.Section>
        );
      })}
    </DropdownComponent>
  );
}
