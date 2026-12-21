import { Action, ActionPanel, Color, Icon, LaunchProps, List } from "@raycast/api";
import { useMemo, useState } from "react";
import { ErrorItem, RomanResultSections } from "./components/RomanResultList";
import { getRomanDateOptions, formatCivilDate, errorMessage } from "./lib/preferences";
import { isoDate, fromRomanDate } from "./lib/roman-calendar";

export default function Command(props: LaunchProps<{ arguments: Arguments.ConvertFromRoman }>) {
  const HINT =
    "Examples: a. d. XII Kal. Ian. MMDCCLXXIX A.V.C. · ante diem tertium Nonas Maias · pridie Idus Martias 44 BCE · Kalendis Ianuariis 2027 · a. d. bis VI Kal. Mart. MMXXVIII A.D.";
  const [text, setText] = useState(props.arguments.romanDate ?? props.fallbackText ?? "");
  const [showingDetail, setShowingDetail] = useState(false);
  const options = getRomanDateOptions();

  const state = useMemo(() => {
    if (!text.trim()) return {};
    try {
      return { result: fromRomanDate(text, options) };
    } catch (error) {
      return { error: errorMessage(error) };
    }
  }, [
    text,
    options.yearCounting,
    options.numerals,
    options.gregorianShift,
    options.macrons,
    options.grammar,
    options.translationLanguage,
  ]);

  const r = state.result;
  const modern = r ? formatCivilDate(r.civil, true) : "";

  return (
    <List
      searchText={text}
      onSearchTextChange={setText}
      searchBarPlaceholder="Roman date, e.g. a. d. XII Kal. Ian. MMDCCLXXIX A.V.C."
      isShowingDetail={showingDetail && !!r}
      filtering={false}
    >
      {!r && !state.error && <List.EmptyView icon={Icon.Calendar} title="Enter a Roman date" description={HINT} />}
      {state.error && <ErrorItem message={state.error} hint={HINT} />}
      {r && (
        <>
          <List.Section title="Civil Date">
            <List.Item
              icon={{ source: Icon.Calendar, tintColor: Color.Green }}
              title={modern}
              subtitle={r.yearAssumed ? "year omitted, using current year" : undefined}
              accessories={[
                ...(r.weekdayMismatch ? [{ tag: { value: "weekday mismatch", color: Color.Orange } }] : []),
                { text: isoDate(r.civil) },
              ]}
              actions={
                <ActionPanel>
                  <Action.CopyToClipboard title="Copy Date" content={formatCivilDate(r.civil)} />
                  <Action.CopyToClipboard title="Copy ISO Date (Proleptic Gregorian)" content={isoDate(r.civil)} />
                  <Action.Paste title="Paste Date" content={formatCivilDate(r.civil)} />
                  <Action
                    title={showingDetail ? "Hide Details" : "Show Details"}
                    icon={Icon.Sidebar}
                    shortcut={{ modifiers: ["cmd"], key: "d" }}
                    onAction={() => setShowingDetail((v) => !v)}
                  />
                </ActionPanel>
              }
              detail={
                <List.Item.Detail
                  markdown={`## ${modern}\n\nJulian date · ${formatCivilDate(r.julian)}\n\n*${r.roman.full.join("<br>")}*`}
                />
              }
            />
          </List.Section>
          <RomanResultSections
            result={r.roman}
            title="Canonical Form"
            showingDetail={showingDetail}
            onToggleDetail={() => setShowingDetail((v) => !v)}
          />
        </>
      )}
    </List>
  );
}
