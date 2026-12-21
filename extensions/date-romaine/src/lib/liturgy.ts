// Comput grégorien de Meeus, Jones et Butcher.
export function easter(year: number) {
  const a = year % 19,
    b = Math.floor(year / 100),
    c = year % 100;
  const f = Math.floor((b + 8) / 25);
  const h = (19 * a + b - Math.floor(b / 4) - Math.floor((b - f + 1) / 3) + 15) % 30;
  const l = (32 + 2 * (b % 4) + 2 * Math.floor(c / 4) - h - (c % 4)) % 7;
  const n = h + l - 7 * Math.floor((a + 11 * h + 22 * l) / 451) + 114;
  return Date.UTC(year, Math.floor(n / 31) - 1, (n % 31) + 1);
}

export function temporal(iso: string, traditional: boolean, language: "fr" | "en" = "fr") {
  const translate = (en: string, fr: string) => (language === "en" ? en : fr);
  const days: Record<number, string> = {
    [-46]: translate("Ash Wednesday · Feria IV Cinerum", "Mercredi des Cendres · Feria IV Cinerum"),
    [-7]: translate("Palm Sunday · Dominica in Palmis", "Rameaux · Dominica in Palmis"),
    [-3]: translate("Holy Thursday · Feria V in Cena Domini", "Jeudi saint · Feria V in Cena Domini"),
    [-2]: translate("Good Friday · Feria VI in Passione Domini", "Vendredi saint · Feria VI in Passione Domini"),
    [-1]: translate("Holy Saturday · Sabbatum Sanctum", "Samedi saint · Sabbatum Sanctum"),
    0: translate("Easter · Dominica Resurrectionis", "Pâques · Dominica Resurrectionis"),
    39: "Ascension · Ascensio Domini",
    49: translate("Pentecost · Dominica Pentecostes", "Pentecôte · Dominica Pentecostes"),
    56: translate("Trinity Sunday · Sanctissima Trinitas", "Trinité · Sanctissima Trinitas"),
    60: translate("Corpus Christi", "Fête-Dieu · Corpus Christi"),
    68: translate("Sacred Heart · Sacratissimum Cor Iesu", "Sacré-Cœur · Sacratissimum Cor Iesu"),
  };

  const y = Number(iso.slice(0, 4)),
    timestamp = Date.parse(iso);
  const delta = (timestamp - easter(y)) / 86400000;
  const christmas = Date.UTC(y, 11, 25);
  const advent = christmas - (21 + (new Date(christmas).getUTCDay() || 7)) * 86400000;
  const baptism = Date.UTC(y, 0, 6) + (7 - new Date(Date.UTC(y, 0, 6)).getUTCDay()) * 86400000;
  const season =
    timestamp >= christmas || timestamp <= (traditional ? Date.UTC(y, 0, 13) : baptism)
      ? translate("Christmas season", "Temps de Noël")
      : timestamp >= advent
        ? translate("Advent", "Avent")
        : delta < (traditional ? -63 : -46)
          ? traditional
            ? translate("After Epiphany", "Après l’Épiphanie")
            : translate("Ordinary Time", "Temps ordinaire")
          : delta < -46
            ? translate("Septuagesima", "Septuagésime")
            : traditional && delta >= -14 && delta < 0
              ? translate("Passiontide", "Temps de la Passion")
              : delta < -3
                ? translate("Lent", "Carême")
                : delta < 0
                  ? translate("Paschal Triduum", "Triduum pascal")
                  : delta <= (traditional ? 55 : 49)
                    ? translate("Easter season", "Temps pascal")
                    : traditional
                      ? translate("After Pentecost", "Après la Pentecôte")
                      : translate("Ordinary Time", "Temps ordinaire");
  const feast =
    days[delta] ||
    (timestamp === christmas
      ? translate("Christmas · Nativitas Domini", "Noël · Nativitas Domini")
      : traditional && delta === -63
        ? "Dominica in Septuagesima"
        : "");
  return { season, feast };
}

export function missal(html: string, language: "fr" | "en" = "fr") {
  const plain = (s: string) =>
    s
      .replace(/<[^>]*>/g, " ")
      .replace(/&amp;/g, "&")
      .replace(/&#x27;|&#39;/g, "’")
      .replace(/\s+/g, " ")
      .trim();
  const heading = plain(html.match(/<h2\b[^>]*>([\s\S]*?)<\/h2>/i)?.[1] ?? "");
  if (!heading) throw Error("Fiche absente");
  const text = plain(html).slice(0, 4000);
  const rank = text.match(/([1-4])(?:st|nd|rd|th) class/i)?.[1];
  const color = text.match(/(white|red|green|violet|purple|rose|black) vestments/i)?.[1].toLowerCase();
  const colors: Record<string, string> = {
    white: "blanc",
    red: "rouge",
    green: "vert",
    violet: "violet",
    purple: "violet",
    rose: "rose",
    black: "noir",
  };
  return [
    heading,
    rank && (language === "en" ? "Class " : "Classe ") + rank,
    color && (language === "en" ? color : colors[color]),
  ]
    .filter(Boolean)
    .join(" · ");
}

type Event = {
  date: number | string;
  name: string;
  grade_lcl?: string;
  color_lcl?: string[];
  color?: string[];
  liturgical_season_lcl?: string;
  event_key?: string;
};
export function general(data: { litcal: Event[] }, iso: string, latin?: { litcal: Event[] }) {
  const events = Object.values(data.litcal).filter((e) => {
    const stamp = Number(e.date);
    const date = Number.isFinite(stamp) ? new Date(stamp * (stamp < 1e11 ? 1000 : 1)).toISOString() : String(e.date);
    return date.startsWith(iso);
  });
  if (!events.length) throw Error("Fiche absente");
  return events
    .map((e) =>
      [
        e.name,
        e.event_key && Object.values(latin?.litcal ?? {}).find((item) => item.event_key === e.event_key)?.name,
        e.grade_lcl,
        e.color_lcl ?? e.color,
        e.liturgical_season_lcl,
      ]
        .filter(Boolean)
        .join(" · "),
    )
    .join("\n\n");
}
