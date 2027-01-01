import { Icon, List } from "@raycast/api";

export const areas: Record<string, string> = {
  AI: "Artificial Intelligence",
  CG: "Graphics and Multimedia",
  CT: "Computing Theory",
  DB: "Databases, Data Mining and Information Retrieval",
  DS: "Architecture, Parallel Computing and Storage",
  HI: "Human-Computer Interaction and Ubiquitous Computing",
  MX: "Interdisciplinary and Emerging Areas",
  NW: "Computer Networks",
  SC: "Network and System Security",
  SE: "Software Engineering, Operating Systems and Languages",
};

export const defaults = { area: "", rank: "", followed: false, byName: false };
export type Filters = typeof defaults;

export function filterMenu(filters: Filters, update: (filters: Filters) => void) {
  const { area, rank, followed, byName } = filters;
  const summary = [followed && "Followed", area, rank && `CCF ${rank}`, byName && "A–Z"].filter(Boolean).join(" · ");
  const choices: { section: string; items: { title: string; change: Partial<Filters>; icon?: Icon }[] }[] = [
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
        title: value ? `${value} · ${areas[value]}` : "All Areas",
        change: { area: value },
        icon: value === area ? Icon.Checkmark : undefined,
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
