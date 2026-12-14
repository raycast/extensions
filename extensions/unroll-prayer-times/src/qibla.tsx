import { Action, ActionPanel, Detail, Icon, environment, getPreferenceValues } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

import { CommonActions } from "./lib/actions";
import { errorText } from "./lib/data";
import { km } from "./lib/diyanet-places";
import { resolvePlace, type Place } from "./lib/location";

const KAABA = { latitude: 21.422487, longitude: 39.826206 };

/** The initial great-circle bearing from a place to the Kaaba, in degrees clockwise from true north. */
export function qiblaBearing(lat: number, lng: number): number {
  const r = Math.PI / 180;
  const φ1 = lat * r;
  const φ2 = KAABA.latitude * r;
  const Δλ = (KAABA.longitude - lng) * r;
  const y = Math.sin(Δλ) * Math.cos(φ2);
  const x = Math.cos(φ1) * Math.sin(φ2) - Math.sin(φ1) * Math.cos(φ2) * Math.cos(Δλ);
  return (((Math.atan2(y, x) / r) % 360) + 360) % 360;
}

const POINTS = ["north", "northeast", "east", "southeast", "south", "southwest", "west", "northwest"];
const pointOf = (deg: number) => POINTS[Math.round(deg / 45) % 8];

/** A compass with the needle on the Qibla, drawn in Unroll's colors so it reads on light and dark. */
function compassSvg(bearing: number): string {
  const c = 230;
  const ticks = Array.from({ length: 72 }, (_, i) => {
    const a = i * 5;
    const long = a % 90 === 0;
    const mid = a % 30 === 0;
    const r1 = long ? 150 : mid ? 156 : 160;
    const rad = ((a - 90) * Math.PI) / 180;
    return `<line x1="${c + r1 * Math.cos(rad)}" y1="${c + r1 * Math.sin(rad)}" x2="${c + 166 * Math.cos(rad)}" y2="${c + 166 * Math.sin(rad)}" stroke="#A8957F" stroke-width="${long ? 3 : mid ? 2 : 1}" stroke-linecap="round" opacity="${long || mid ? 1 : 0.6}"/>`;
  }).join("");
  const label = (text: string, a: number, color = "#A8957F") => {
    const rad = ((a - 90) * Math.PI) / 180;
    return `<text x="${c + 128 * Math.cos(rad)}" y="${c + 128 * Math.sin(rad) + 8}" text-anchor="middle" font-family="-apple-system, Helvetica, sans-serif" font-size="22" font-weight="600" fill="${color}">${text}</text>`;
  };
  return `<svg xmlns="http://www.w3.org/2000/svg" width="460" height="460" viewBox="0 0 460 460">
  <circle cx="${c}" cy="${c}" r="176" fill="none" stroke="#A8957F" stroke-opacity="0.35" stroke-width="2"/>
  ${ticks}
  ${label("N", 0, "#E8566C")}${label("E", 90)}${label("S", 180)}${label("W", 270)}
  <g transform="rotate(${bearing.toFixed(1)} ${c} ${c})">
    <line x1="${c}" y1="${c + 40}" x2="${c}" y2="${c - 96}" stroke="#C9A27E" stroke-width="8" stroke-linecap="round"/>
    <polygon points="${c},${c - 132} ${c - 18},${c - 96} ${c + 18},${c - 96}" fill="#C9A27E"/>
    <rect x="${c - 14}" y="${c - 222}" width="28" height="28" rx="3" fill="#2B1D14" stroke="#D9B790" stroke-width="2"/>
    <line x1="${c - 14}" y1="${c - 213}" x2="${c + 14}" y2="${c - 213}" stroke="#D9B790" stroke-width="3"/>
  </g>
  <circle cx="${c}" cy="${c}" r="10" fill="#C9A27E"/>
</svg>`;
}

function markdown(place: Place, bearing: number): string {
  const file = join(environment.supportPath, `qibla-compass-${Math.round(bearing * 10)}.svg`);
  writeFileSync(file, compassSvg(bearing));
  const deg = Math.round(bearing);
  return `## Face ${deg}° ${pointOf(bearing)}

From ${place.name}, the Kaaba lies ${deg}° clockwise from true north.

![Qibla compass](${pathToFileURL(file).href}?raycast-height=260)`;
}

export default function Qibla() {
  const { city } = getPreferenceValues<Preferences>();
  const { data: place, isLoading, error, revalidate } = usePromise(resolvePlace, [city], { onError: () => {} });
  const bearing = place ? qiblaBearing(place.latitude, place.longitude) : undefined;
  const distance = place ? km(place.latitude, place.longitude, KAABA.latitude, KAABA.longitude) : undefined;
  const text = error ? errorText(error) : undefined;

  return (
    <Detail
      isLoading={isLoading}
      markdown={
        place && bearing !== undefined ? markdown(place, bearing) : text ? `## ${text.title}\n\n${text.subtitle}` : ""
      }
      metadata={
        place &&
        bearing !== undefined &&
        distance !== undefined && (
          <Detail.Metadata>
            <Detail.Metadata.Label title="Qibla" text={`${bearing.toFixed(1)}° from true north`} icon={Icon.Compass} />
            <Detail.Metadata.Label
              title="Distance to the Kaaba"
              text={`${Math.round(distance).toLocaleString("en-US")} km`}
              icon={Icon.Airplane}
            />
            <Detail.Metadata.Label
              title="From"
              text={place.approximate ? `${place.name}, approximately` : place.name}
              icon={Icon.Pin}
            />
            <Detail.Metadata.Separator />
            <Detail.Metadata.Link
              title="On Your Phone"
              text="Google Qibla Finder"
              target="https://qiblafinder.withgoogle.com/"
            />
          </Detail.Metadata>
        )
      }
      actions={
        <ActionPanel>
          {bearing !== undefined && (
            <Action.CopyToClipboard title="Copy Bearing" content={`${bearing.toFixed(1)}°`} icon={Icon.Compass} />
          )}
          <CommonActions onReload={revalidate} />
        </ActionPanel>
      }
    />
  );
}
