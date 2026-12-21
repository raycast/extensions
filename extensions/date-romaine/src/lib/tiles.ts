import type { RomanDateResult } from "./roman-calendar";

// Raycast présente les tuiles dans cet ordre, de une à quatre par page.
export function calendarTiles(r: RomanDateResult, civil: string) {
  const t = (en: string, fr: string) => (r.options.language === "en" ? en : fr);
  const abbreviated = r.abbreviated + " " + r.yearAbbreviated;
  const marker = { kal: t("Kalends", "Kalendes"), non: "Nones", id: "Ides" }[r.type];
  const count =
    r.n === 1
      ? t("Today", "Aujourd’hui")
      : r.n === 2
        ? t("The day before", "La veille")
        : t("Count · ", "Décompte · ") + r.n + (r.bis ? " bis" : "");
  return [
    { id: "abbreviated", icon: "temple.png", title: r.abbreviated, subtitle: r.weekdayLatin, copy: abbreviated },
    {
      id: "latin",
      icon: "icon.png",
      title: r.yearAbbreviated,
      subtitle: t("Year · ", "Année · ") + r.civil.year,
      copy: r.full.join("\n"),
    },
    { id: "translation", icon: "calendar", title: civil, subtitle: r.translation[0], copy: r.translation.join(", ") },
    { id: "marker", icon: "book", title: marker, subtitle: count, copy: r.latin },
  ];
}
