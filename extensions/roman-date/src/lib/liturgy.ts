// Gregorian Easter computus by Meeus, Jones, and Butcher.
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

export function temporal(iso: string, traditional: boolean) {
  const days: Record<number, string> = {
    [-46]: "Ash Wednesday · Feria IV Cinerum",
    [-7]: "Palm Sunday · Dominica in Palmis",
    [-3]: "Holy Thursday · Feria V in Cena Domini",
    [-2]: "Good Friday · Feria VI in Passione Domini",
    [-1]: "Holy Saturday · Sabbatum Sanctum",
    0: "Easter · Dominica Resurrectionis",
    39: "Ascension · Ascensio Domini",
    49: "Pentecost · Dominica Pentecostes",
    56: "Trinity Sunday · Sanctissima Trinitas",
    60: "Corpus Christi",
    68: "Sacred Heart · Sacratissimum Cor Iesu",
  };

  const y = Number(iso.slice(0, 4)),
    timestamp = Date.parse(iso);
  const delta = (timestamp - easter(y)) / 86400000;
  const christmas = Date.UTC(y, 11, 25);
  const advent = christmas - (21 + (new Date(christmas).getUTCDay() || 7)) * 86400000;
  const baptism = Date.UTC(y, 0, 6) + (7 - new Date(Date.UTC(y, 0, 6)).getUTCDay()) * 86400000;
  const season =
    timestamp >= christmas || timestamp <= (traditional ? Date.UTC(y, 0, 13) : baptism)
      ? "Christmas season"
      : timestamp >= advent
        ? "Advent"
        : delta < (traditional ? -63 : -46)
          ? traditional
            ? "After Epiphany"
            : "Ordinary Time"
          : delta < -46
            ? "Septuagesima"
            : traditional && delta >= -14 && delta < 0
              ? "Passiontide"
              : delta < -3
                ? "Lent"
                : delta < 0
                  ? "Paschal Triduum"
                  : delta <= (traditional ? 55 : 49)
                    ? "Easter season"
                    : traditional
                      ? "After Pentecost"
                      : "Ordinary Time";
  const feast =
    days[delta] ||
    (timestamp === christmas
      ? "Christmas · Nativitas Domini"
      : traditional && delta === -63
        ? "Dominica in Septuagesima"
        : "");
  return { season, feast };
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
  if (!events.length) throw Error("No calendar entry found");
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
