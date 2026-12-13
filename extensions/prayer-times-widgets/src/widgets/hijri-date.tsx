import { Action, ActionPanel, Widget } from "@raycast/api";
import { OpenPreferencesAction, OpenTodayCommandAction } from "../lib/actions";
import { getStrings } from "../lib/i18n";
import { rtlDisplay } from "../lib/rtl";
import { useHijriState } from "../lib/use-hijri-state";

export default function HijriDateWidget() {
  const state = useHijriState();
  const { language } = state.settings;
  const strings = getStrings(language);
  const { hijriTitleWithEra, gregorianSubtitle } = state.display;

  return (
    <Widget.Status
      title={rtlDisplay(hijriTitleWithEra, language)}
      subtitle={rtlDisplay(gregorianSubtitle, language)}
      isLoading={false}
      actions={
        <ActionPanel>
          <Action.CopyToClipboard title={strings.copyHijriDate} content={hijriTitleWithEra} />
          <OpenTodayCommandAction language={language} />
          <Action.CopyToClipboard
            title={strings.copyFullDate}
            content={`${hijriTitleWithEra} — ${gregorianSubtitle}`}
          />
          <OpenPreferencesAction language={language} />
        </ActionPanel>
      }
    />
  );
}
