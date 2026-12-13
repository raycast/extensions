import { Action, ActionPanel, Detail, getPreferenceValues, Icon } from "@raycast/api";
import { OpenPreferencesAction, OpenTodayCommandAction } from "./lib/actions";
import { localizeDigits } from "./lib/format";
import { getMethodDisplayName, getStrings } from "./lib/i18n";
import { parseSettings, resolveLocation } from "./lib/preferences";
import {
  buildQiblaCompassSvgDataUri,
  calculateQiblaInfo,
  formatQiblaBearing,
  KAABA_LATITUDE,
  KAABA_LONGITUDE,
} from "./lib/qibla";
import { joinDisplayParts, rtlDisplay } from "./lib/rtl";
import type { RawExtensionPreferences } from "./lib/types";

export default function QiblaCommand() {
  const rawPrefs = getPreferenceValues<RawExtensionPreferences>();
  const settings = parseSettings(rawPrefs);
  const { language } = settings;
  const strings = getStrings(language);
  const locationResult = resolveLocation(rawPrefs, language);

  if (locationResult.status !== "ok") {
    const title = rtlDisplay(
      locationResult.status === "no-location" ? strings.noLocationTitle : strings.invalidCoordsTitle,
      language,
    );
    const subtitle = rtlDisplay(
      locationResult.status === "no-location" ? strings.noLocationSubtitle : strings.invalidCoordsSubtitle,
      language,
    );
    return (
      <Detail
        markdown={`# ${title}\n\n${subtitle}`}
        actions={
          <ActionPanel>
            <OpenPreferencesAction language={language} />
          </ActionPanel>
        }
      />
    );
  }

  const { location } = locationResult;
  const info = calculateQiblaInfo(location.latitude, location.longitude);
  const bearingText = formatQiblaBearing(info, language, settings.arabicNumerals);
  const cardinalText = language === "ar" ? info.cardinalAr : info.cardinalEn;

  const kmText = localizeDigits(Math.round(info.distanceKm).toLocaleString("en-US"), language, settings.arabicNumerals);
  const miText = localizeDigits(
    Math.round(info.distanceMiles).toLocaleString("en-US"),
    language,
    settings.arabicNumerals,
  );
  const distanceDisplay = info.isAtKaaba
    ? rtlDisplay(strings.atKaabaNote, language)
    : joinDisplayParts([`${kmText} ${strings.kmUnit}`, `${miText} ${strings.miUnit}`], " · ", language);

  const coordsText = `${location.latitude.toFixed(4)}°, ${location.longitude.toFixed(4)}°`;
  const locationTitle = location.displayName || coordsText;
  const compassLabel = info.isAtKaaba ? (language === "ar" ? "الكعبة" : "Kaaba") : bearingText;
  const compassUri = buildQiblaCompassSvgDataUri(info.bearingDegrees, compassLabel, language);

  const mapsUrl = `https://www.google.com/maps/dir/?api=1&origin=${location.latitude},${location.longitude}&destination=${KAABA_LATITUDE},${KAABA_LONGITUDE}`;
  const markdown = `![Qibla Compass](${compassUri})`;

  return (
    <Detail
      navigationTitle={joinDisplayParts([strings.qiblaDirection, locationTitle], " — ", language)}
      markdown={markdown}
      metadata={
        <Detail.Metadata>
          <Detail.Metadata.Label
            title={strings.qiblaBearing}
            text={rtlDisplay(bearingText, language)}
            icon={Icon.Compass}
          />
          <Detail.Metadata.Label title={strings.qiblaDirection} text={rtlDisplay(cardinalText, language)} />
          <Detail.Metadata.Label title={strings.distanceToKaaba} text={distanceDisplay} />
          <Detail.Metadata.Separator />
          <Detail.Metadata.Label title={strings.locationLabel} text={rtlDisplay(locationTitle, language)} />
          <Detail.Metadata.Label title={strings.coordinatesLabel} text={coordsText} />
          <Detail.Metadata.Label
            title={strings.methodLabel}
            text={rtlDisplay(getMethodDisplayName(settings.method, language), language)}
          />
        </Detail.Metadata>
      }
      actions={
        <ActionPanel>
          <Action.CopyToClipboard title={strings.copyBearing} content={bearingText} />
          <Action.OpenInBrowser title={strings.openInMaps} url={mapsUrl} icon={Icon.Map} />
          <OpenTodayCommandAction language={language} />
          <OpenPreferencesAction language={language} />
        </ActionPanel>
      }
    />
  );
}
