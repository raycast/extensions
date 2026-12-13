import { Action, ActionPanel, Widget } from "@raycast/api";
import { OpenPreferencesAction, OpenTodayCommandAction } from "../lib/actions";
import { useHijriState } from "../lib/use-hijri-state";

export default function HijriDateWidget() {
  const state = useHijriState();
  const { hijriTitleWithEra, gregorianSubtitle } = state.display;

  return (
    <Widget.Status
      title={hijriTitleWithEra}
      subtitle={gregorianSubtitle}
      isLoading={false}
      actions={
        <ActionPanel>
          <Action.CopyToClipboard title="Copy Hijri Date" content={hijriTitleWithEra} />
          <OpenTodayCommandAction />
          <Action.CopyToClipboard title="Copy Full Date" content={`${hijriTitleWithEra} — ${gregorianSubtitle}`} />
          <OpenPreferencesAction />
        </ActionPanel>
      }
    />
  );
}
