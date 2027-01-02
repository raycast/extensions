import { Action, ActionPanel, Detail, getPreferenceValues, Icon } from "@raycast/api";
import { OpenPreferencesAction, OpenTodayCommandAction } from "./lib/actions";
import { getMethodDisplayName } from "./lib/format";
import { parseSettings, resolveLocation } from "./lib/preferences";
import {
  buildQiblaCompassSvgDataUri,
  calculateQiblaInfo,
  formatQiblaBearing,
  KAABA_LATITUDE,
  KAABA_LONGITUDE,
} from "./lib/qibla";

export default function QiblaCommand() {
  const rawPrefs = getPreferenceValues<Preferences>();
  const settings = parseSettings(rawPrefs);
  const locationResult = resolveLocation(rawPrefs);

  if (locationResult.status !== "ok") {
    const subtitle =
      locationResult.status === "no-location" ? "Choose a city in preferences" : "Check latitude and longitude";
    return (
      <Detail
        markdown={`# Set your location\n\n${subtitle}`}
        actions={
          <ActionPanel>
            <OpenPreferencesAction />
          </ActionPanel>
        }
      />
    );
  }

  const { location } = locationResult;
  const info = calculateQiblaInfo(location.latitude, location.longitude);
  const bearingText = formatQiblaBearing(info);

  const kmText = Math.round(info.distanceKm).toLocaleString("en-US");
  const miText = Math.round(info.distanceMiles).toLocaleString("en-US");
  const distanceDisplay = info.isAtKaaba ? "You are at Al-Masjid al-Haram" : `${kmText} km · ${miText} mi`;

  const coordsText = `${location.latitude.toFixed(4)}°, ${location.longitude.toFixed(4)}°`;
  const locationTitle = location.displayName || coordsText;
  const compassLabel = info.isAtKaaba ? "Kaaba" : bearingText;
  const compassUri = buildQiblaCompassSvgDataUri(info.bearingDegrees, compassLabel);

  const mapsUrl = `https://www.google.com/maps/dir/?api=1&origin=${location.latitude},${location.longitude}&destination=${KAABA_LATITUDE},${KAABA_LONGITUDE}`;
  const markdown = `![Qibla Compass](${compassUri})`;

  return (
    <Detail
      markdown={markdown}
      metadata={
        <Detail.Metadata>
          <Detail.Metadata.Label title="Bearing" text={bearingText} icon={Icon.Compass} />
          <Detail.Metadata.Label title="Direction" text={info.cardinal} />
          <Detail.Metadata.Label title="Distance to Kaaba" text={distanceDisplay} />
          <Detail.Metadata.Separator />
          <Detail.Metadata.Label title="Location" text={locationTitle} />
          <Detail.Metadata.Label title="Coordinates" text={coordsText} />
          <Detail.Metadata.Label title="Calculation Method" text={getMethodDisplayName(settings.method)} />
        </Detail.Metadata>
      }
      actions={
        <ActionPanel>
          <Action.CopyToClipboard title="Copy Qibla Bearing" content={bearingText} />
          <Action.OpenInBrowser title="Open Kaaba in Maps" url={mapsUrl} icon={Icon.Map} />
          <OpenTodayCommandAction />
          <OpenPreferencesAction />
        </ActionPanel>
      }
    />
  );
}
