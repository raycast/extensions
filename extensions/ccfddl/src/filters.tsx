import { Color, Icon, Image, List } from "@raycast/api";

function researchArea(name: string, source: Icon, tintColor: Color) {
  return { name, icon: { source, tintColor } };
}

export const areas: Record<string, ReturnType<typeof researchArea>> = {
  AI: researchArea("Artificial Intelligence", Icon.Brain, Color.Purple),
  CG: researchArea("Graphics and Multimedia", Icon.Image, Color.Magenta),
  CT: researchArea("Computing Theory", Icon.Calculator, Color.Blue),
  DB: researchArea("Databases, Data Mining and Information Retrieval", Icon.HardDrive, Color.Blue),
  DS: researchArea("Architecture, Parallel Computing and Storage", Icon.ComputerChip, Color.Green),
  HI: researchArea("Human-Computer Interaction and Ubiquitous Computing", Icon.Mouse, Color.Magenta),
  MX: researchArea("Interdisciplinary and Emerging Areas", Icon.Layers, Color.Purple),
  NW: researchArea("Computer Networks", Icon.Network, Color.Green),
  SC: researchArea("Network and System Security", Icon.Shield, Color.Blue),
  SE: researchArea("Software Engineering, Operating Systems and Languages", Icon.Code, Color.Purple),
};

export const defaults = { area: "", rank: "", followed: false, byName: false };
export type Filters = typeof defaults;

export function filterMenu(filters: Filters, update: (filters: Filters) => void) {
  const { area, rank, followed, byName } = filters;
  const summary = [followed && "Followed", area, rank && `CCF ${rank}`, byName && "A–Z"].filter(Boolean).join(" · ");
  const choices: { section: string; items: { title: string; change: Partial<Filters>; icon?: Image.ImageLike }[] }[] = [
    {
      section: "Conferences",
      items: [
        {
          title: followed ? "Include All Conferences" : "Followed Only",
          change: { followed: !followed },
          icon: Icon.Star,
        },
        { title: "Clear Filters", change: { ...defaults, byName }, icon: Icon.XMarkCircle },
      ],
    },
    {
      section: "CCF Rank",
      items: ["", "A", "B", "C", "N"].map((value) => ({
        title: value === "N" ? "Unranked (N)" : value ? `CCF ${value}` : "All Ranks",
        change: { rank: value },
        icon: value === rank ? Icon.Checkmark : undefined,
      })),
    },
    {
      section: "Research Area",
      items: ["", ...Object.keys(areas)].map((value) => ({
        title: value ? `${value} · ${areas[value].name}` : "All Areas",
        change: { area: value },
        icon: value === area ? Icon.Checkmark : areas[value]?.icon,
      })),
    },
    {
      section: "Sort by",
      items: [
        { title: "Next Deadline", change: { byName: false }, icon: byName ? undefined : Icon.Checkmark },
        { title: "Conference Name", change: { byName: true }, icon: byName ? Icon.Checkmark : undefined },
      ],
    },
  ];

  return (
    <List.Dropdown
      tooltip="Filter and Sort Conferences"
      placeholder="Find a filter or sort order…"
      value={`current:${summary}`}
      onChange={(title) => {
        const option = choices.flatMap((group) => group.items).find((item) => item.title === title);
        if (option) update({ ...filters, ...option.change });
      }}
    >
      <List.Dropdown.Item value={`current:${summary}`} title={summary || "All Conferences"} icon={Icon.Filter} />
      {choices.map(({ section, items }) => (
        <List.Dropdown.Section key={section} title={section}>
          {items.map(({ title, icon }) => (
            <List.Dropdown.Item key={title} value={title} title={title} icon={icon} />
          ))}
        </List.Dropdown.Section>
      ))}
    </List.Dropdown>
  );
}
