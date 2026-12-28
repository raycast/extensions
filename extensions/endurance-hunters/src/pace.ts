export const toolsURL = "https://endurance-hunters.ru/en/tools";

function clock(seconds: number) {
  const pad = (n: number) => String(n).padStart(2, "0");
  const minutes = Math.floor(seconds / 60);
  const prefix = minutes < 60 ? String(minutes) : `${Math.floor(minutes / 60)}:${pad(minutes % 60)}`;
  return `${prefix}:${pad(seconds % 60)}`;
}

export function calculate(distance: string, time: string, stops = "") {
  const km = Number(distance.replace(",", "."));
  if (!/^\d{1,4}([.,]\d{1,4})?$/.test(distance) || km <= 0 || km > 1000) {
    throw new Error("Enter a distance from 0.0001 to 1000 km, e.g. 21.0975.");
  }
  if (!/^\d{1,3}:([0-5]\d:)?[0-5]\d$/.test(time)) {
    throw new Error("Enter minutes and seconds or include hours, e.g. 25:00 or 1:45:00.");
  }
  const seconds = time.split(":").reduce((total, part) => total * 60 + Number(part), 0);
  const stations = new Map<number, number>();
  function schedule(marker: number, pause: number) {
    if (marker >= km || pause > 900 || stations.has(marker)) {
      throw new Error("Use each kilometer once, before the finish, with a stop of 1–900 seconds.");
    }
    stations.set(marker, pause);
  }
  if (/^[1-9]\d{0,2}\/[1-9]\d{0,2}$/.test(stops)) {
    const [interval, pause] = stops.split("/").map(Number);
    if (interval >= km) throw new Error("Use an interval shorter than your race.");
    for (let marker = interval; marker < km; marker += interval) schedule(marker, pause);
  } else if (stops) {
    for (const item of stops.split(",")) {
      if (!/^[1-9]\d{0,2}=[1-9]\d{0,2}$/.test(item.trim())) {
        throw new Error("Try 5/20 for regular stops or 2=15,7=45 for individual aid stations.");
      }
      const [marker, pause] = item.split("=").map(Number);
      schedule(marker, pause);
    }
  }
  // Integer tenths of a meter preserve half-marathon rounding ties.
  const units = Math.round(km * 10000);
  const resting = Array.from(stations.values()).reduce((sum, duration) => sum + duration, 0);
  const moving = seconds - resting;
  const paceSeconds = Math.round((moving * 10000) / units);
  if (paceSeconds < 1) throw new Error("Allow more time for running or reduce the stops.");
  // Keep durations numeric. Spreadsheet applications can interpret m:ss as h:mm.
  const rows = ["km\tArrival (s)\tDeparture (s)\tStop (s)"];
  let stopped = 0;
  const splits = Array.from({ length: Math.ceil(km) }, (_, index) => {
    const point = Math.min((index + 1) * 10000, units);
    const distance = point / 10000;
    const arrive = Math.round((moving * point) / units) + stopped;
    const pause = stations.get(distance) ?? 0;
    rows.push([distance, arrive, arrive + pause, pause].join("\t"));
    stopped += pause;
    const split = { distance: String(distance), elapsed: clock(arrive) };
    return resting ? { ...split, depart: clock(arrive + pause) } : split;
  });
  return { pace: clock(paceSeconds), breaks: clock(resting), splits, table: rows.join("\n") };
}
