export const toolsURL = "https://endurance-hunters.ru/en/tools";

function clock(seconds: number) {
  const pad = (n: number) => String(n).padStart(2, "0");
  const minutes = Math.floor(seconds / 60);
  const prefix = minutes < 60 ? String(minutes) : `${Math.floor(minutes / 60)}:${pad(minutes % 60)}`;
  return `${prefix}:${pad(seconds % 60)}`;
}

export function calculate(distance: string, time: string) {
  const km = Number(distance.replace(",", "."));
  if (!/^\d{1,4}([.,]\d{1,4})?$/.test(distance) || km <= 0 || km > 1000) {
    throw new Error("Enter a distance from 0.0001 to 1000 km, e.g. 21.0975.");
  }
  if (!/^\d{1,3}:([0-5]\d:)?[0-5]\d$/.test(time)) {
    throw new Error("Enter minutes and seconds or include hours, e.g. 25:00 or 1:45:00.");
  }
  const seconds = time.split(":").reduce((total, part) => total * 60 + Number(part), 0);
  // Keep tenths of metres so half-marathons and rounding ties stay exact.
  const units = Math.round(km * 10000);
  const elapsedAt = (point: number) => Math.round((seconds * point) / units);
  const paceSeconds = elapsedAt(10000);
  if (paceSeconds < 1) throw new Error("Enter a longer elapsed time.");
  const splits = Array.from({ length: Math.ceil(km) }, (_, index) => {
    const point = Math.min((index + 1) * 10000, units);
    return { distance: String(point / 10000), elapsed: clock(elapsedAt(point)) };
  });
  return { pace: clock(paceSeconds), splits };
}
