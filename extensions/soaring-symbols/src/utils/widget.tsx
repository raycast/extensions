import { Action, Clipboard, Icon, launchCommand, LaunchType, showToast, Toast } from "@raycast/api";
import { showFailureToast } from "@raycast/utils";
import type { Airline } from "soaring-symbols";
import { countryName, iataCode, previewUrl } from "./airlines";
import { getSVGContent } from "./fetch";

// What a widget can show: airlines still flying that have an icon
export const withIcons = (airlines: Airline[]): Airline[] => airlines.filter((a) => a.assets.icon && !a.defunct);

const gcd = (a: number, b: number): number => (b ? gcd(b, a % b) : a);

// A step coprime with the count visits every airline before repeating, in an
// order that jumps around
const stepFor = (count: number) => {
  let step = 97;
  while (gcd(step, count) !== 1) step += 1;

  return step;
};

const DAY_MS = 24 * 60 * 60 * 1000;

// The same airline for everyone on a local day, changing at midnight. Sorted
// by slug, so a release that reorders the list doesn't change the pick.
export const airlineOfTheDay = (airlines: Airline[], date: Date): Airline | undefined => {
  const pool = [...withIcons(airlines)].sort((a, b) => a.slug.localeCompare(b.slug));
  if (!pool.length) return undefined;

  const day = Math.floor(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) / DAY_MS);

  return pool[(day * stepFor(pool.length)) % pool.length];
};

export const randomAirline = (airlines: Airline[]): Airline | undefined => {
  const pool = withIcons(airlines);

  return pool[Math.floor(Math.random() * pool.length)];
};

// The airline's main brand color, or its icon's first color
export const brandColor = (airline: Airline): string | undefined =>
  airline.branding?.primary_color ?? airline.assets.icon?.colors[0];

// "VN · HVN · Vietnam", leaving out what the airline lacks
export const airlineCodes = (airline: Airline): string =>
  [iataCode(airline), airline.icao, airline.country ? countryName(airline.country) : undefined]
    .filter(Boolean)
    .join(" · ");

// Widgets can't push views, so this opens Airline Information searched to the airline
export const OpenAirlineInfoAction = (props: { airline: Airline }) => (
  <Action
    title="Open Airline Information"
    icon={Icon.Airplane}
    onAction={() =>
      launchCommand({
        name: "airline-info",
        type: LaunchType.UserInitiated,
        context: { search: props.airline.name },
      })
    }
  />
);

export const CopyIconSVGAction = (props: { airline: Airline }) => {
  const url = previewUrl(props.airline, "icon");
  if (!url) return null;

  return (
    <Action
      title="Copy Icon SVG"
      icon={Icon.CopyClipboard}
      onAction={async () => {
        try {
          await Clipboard.copy(await getSVGContent(url));
          await showToast({ style: Toast.Style.Success, title: "SVG copied to clipboard" });
        } catch (error) {
          await showFailureToast(error, { title: "Couldn't copy the SVG" });
        }
      }}
    />
  );
};
