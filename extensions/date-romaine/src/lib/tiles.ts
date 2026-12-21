import type { RomanDateResult } from "./roman-calendar";

// Raycast présente les tuiles dans cet ordre, de une à quatre par page.
export function calendarTiles(r: RomanDateResult, civil: string) {
  const abbreviated = r.abbreviated + " " + r.yearAbbreviated;
  const french = r.options.translationLanguage === "fr";
  const marker = { kal: french ? "Calendes" : "Kalends", non: "Nones", id: "Ides" }[r.type];
  const count =
    r.n === 1
      ? french
        ? "Aujourd’hui"
        : "Today"
      : r.n === 2
        ? french
          ? "La veille"
          : "The day before"
        : (french ? "Décompte · " : "Count · ") + r.n + (r.bis ? " bis" : "");
  return [
    { id: "abbreviated", icon: "temple.png", title: r.abbreviated, subtitle: r.weekdayLatin, copy: abbreviated },
    {
      id: "latin",
      icon: "icon.png",
      title: r.yearAbbreviated,
      subtitle: (french ? "Année · " : "Year · ") + r.civil.year,
      copy: r.full.join("\n"),
    },
    { id: "translation", icon: "calendar", title: civil, subtitle: r.translation[0], copy: r.translation.join(", ") },
    { id: "marker", icon: "book", title: marker, subtitle: count, copy: r.latin },
  ];
}
