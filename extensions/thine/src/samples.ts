import type { Entry, Kind } from "./data";

const examples: Record<Kind, Entry[]> = {
  summary: [
    {
      id: "summary:demo1",
      title: "First impressions of the prototype",
      when: "2026-12-15T13:45:00Z",
      excerpt:
        "Maya found the search bar straight away. She wanted to filter conversations by person and return to a specific moment without reading the whole note.",
    },
    {
      id: "summary:demo2",
      title: "Planning a weekend hike",
      when: "2026-12-14T18:10:00Z",
      excerpt:
        "The group picked the lake trail for Saturday. Sam will check the forecast on Friday, and Robin offered to bring coffee.",
    },
    {
      id: "summary:demo3",
      title: "Catch-up with Alex",
      when: "2026-12-12T16:40:00Z",
      excerpt:
        "Alex suggested interviewing new customers before the next release. The first question will be how they found the product.",
    },
  ],
  note: [
    {
      id: "note:demo1",
      title: "Product review",
      when: "2026-12-15T10:00:00Z",
      excerpt: "The team chose to test a shorter setup flow. Maya will share a prototype on Friday.",
    },
    {
      id: "note:demo2",
      title: "Customer interview debrief",
      when: "2026-12-13T15:00:00Z",
      excerpt:
        "Three customers mentioned search. Next week the team will test whether topic filters help people find decisions.",
    },
  ],
};

export function samples(kind: Kind, query: string) {
  return examples[kind].filter((item) =>
    (item.title + " " + item.excerpt).toLowerCase().includes(query.toLowerCase().trim()),
  );
}
