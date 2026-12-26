// The API returns Kyiv wall-clock time in several layouts
export function parseApiDate(value: string): Date | undefined {
  const match =
    value.match(/^(?<y>\d{4})-(?<m>\d{2})-(?<d>\d{2})(?: (?<time>\d{2}:\d{2}))?/) ??
    value.match(/^(?<d>\d{2})[.-](?<m>\d{2})[.-](?<y>\d{4})(?: (?<time>\d{2}:\d{2}))?/);
  if (!match?.groups) return undefined;

  const { y, m, d, time } = match.groups;
  const [hours, minutes] = time ? time.split(":").map(Number) : [0, 0];
  return new Date(Number(y), Number(m) - 1, Number(d), hours, minutes);
}

// "Dec 25" or "Dec 25, 11:38"
export function formatShortDate(value: string, withTime = false): string {
  const date = parseApiDate(value);
  if (!date) return value;

  const day = date.toLocaleDateString("en-US", { month: "short", day: "numeric" });
  const hasTime = date.getHours() !== 0 || date.getMinutes() !== 0;
  if (!withTime || !hasTime) return day;

  const pad = (part: number) => String(part).padStart(2, "0");
  return `${day}, ${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

export function formatMoney(value: number): string {
  return `${value.toLocaleString("en-US")} UAH`;
}

export function formatNumber(value: string): string {
  return value.replace(/^(\d{2})(\d{4})(\d{4})(\d{4})$/, "$1 $2 $3 $4");
}

export function formatPhone(value: string): string {
  return value.replace(/^\+?(380)(\d{2})(\d{3})(\d{2})(\d{2})$/, "+$1 $2 $3 $4 $5");
}

// Nova Poshta's placeholder counterparty for individuals
const PRIVATE_PERSON = "Приватна особа";

// Surname and first name only, without the patronymic
export function shortName(name?: string): string | undefined {
  return name?.trim().split(/\s+/).slice(0, 2).join(" ");
}

// Companies are shown by their name with the contact person below, like in the app
export function party(counterparty?: string, contact?: string): { name?: string; contact?: string } {
  const words = (value = "") => value.toLocaleLowerCase("uk-UA").split(/\s+/);
  const nameWords = words(shortName(contact));
  const isSamePerson = nameWords.length > 1 && nameWords.every((word) => words(counterparty).includes(word));
  const company =
    counterparty && counterparty !== PRIVATE_PERSON && counterparty !== contact && !isSamePerson ? counterparty : "";
  return company ? { name: company, contact: shortName(contact) } : { name: shortName(contact ?? counterparty) };
}

const WEEKDAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];

export function openingState(schedule: Record<string, string> | undefined, now = new Date()) {
  if (!schedule) return undefined;

  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: "Europe/Kyiv",
    weekday: "long",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(now);
  const part = (type: Intl.DateTimeFormatPartTypes) => parts.find((item) => item.type === type)?.value ?? "";
  const weekday = part("weekday");
  if (!schedule[weekday]) return undefined;

  // A day off has no times in its value
  const hoursOf = (day: string) => schedule[day]?.match(/\d{2}:\d{2}/g) ?? [];
  const [opens, closes] = hoursOf(weekday);
  const time = `${part("hour")}:${part("minute")}`;
  if (opens && closes) {
    if (time < opens) return { isOpen: false, note: `Opens at ${opens}` };
    if (time < closes) return { isOpen: true, note: `Closes at ${closes}` };
  }

  // Closed for the rest of the day: look for the next day with opening hours
  const today = WEEKDAYS.indexOf(weekday);
  for (let offset = 1; offset <= WEEKDAYS.length; offset++) {
    const day = WEEKDAYS[(today + offset) % WEEKDAYS.length];
    const [next] = hoursOf(day);
    if (next) {
      return { isOpen: false, note: `Opens ${offset === 1 ? "tomorrow" : day.slice(0, 3)} at ${next}` };
    }
  }
  return { isOpen: false, note: "No opening hours this week" };
}
