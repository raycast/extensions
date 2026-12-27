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
  let interval = 0;
  let pause = 0;
  if (stops) {
    if (!/^[1-9]\d{0,2}\/[1-9]\d{0,2}$/.test(stops)) {
      throw new Error("Use whole kilometers and seconds, e.g. 5/20 for 20 seconds every 5 km.");
    }
    [interval, pause] = stops.split("/").map(Number);
    if (interval >= km || pause > 900) throw new Error("Use an interval shorter than your race and 1–900 seconds.");
  }
  // Integer tenths of a meter preserve half-marathon rounding ties.
  const units = Math.round(km * 10000);
  const stopsBefore = (point: number) => (interval ? Math.floor((point - 1) / (interval * 10000)) : 0);
  const resting = pause * stopsBefore(units);
  const moving = seconds - resting;
  const paceSeconds = Math.round((moving * 10000) / units);
  if (paceSeconds < 1) throw new Error("Allow more time for running or reduce the stops.");
  const splits = Array.from({ length: Math.ceil(km) }, (_, index) => {
    const point = Math.min((index + 1) * 10000, units);
    const arrive = Math.round((moving * point) / units) + pause * stopsBefore(point);
    const split = { distance: String(point / 10000), elapsed: clock(arrive) };
    if (!interval) return split;
    const stop = point !== units && (index + 1) % interval === 0;
    return { ...split, depart: clock(arrive + (stop ? pause : 0)) };
  });
  const table = [
    "km\tArrival\tDeparture",
    ...splits.map((s) => [s.distance, s.elapsed, "depart" in s ? s.depart : s.elapsed].join("\t")),
  ].join("\n");
  return { pace: clock(paceSeconds), breaks: clock(resting), splits, table };
}
