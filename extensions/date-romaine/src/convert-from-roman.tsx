import { Action, ActionPanel, Color, Icon, LaunchProps, List } from "@raycast/api";
import { useMemo, useState } from "react";
import { ErrorItem, RomanResultSections } from "./components/RomanResultList";
import { getRomanDateOptions, formatCivilDate, errorMessage } from "./lib/preferences";
import { isoDate, fromRomanDate } from "./lib/roman-calendar";

export default function Command(props: LaunchProps<{ arguments: Arguments.ConvertFromRoman }>) {
  const options = getRomanDateOptions();
  const french = options.translationLanguage === "fr";
  const HINT = french
    ? "Exemples : a. d. XII Kal. Ian. MMDCCLXXIX A.V.C. · pridie Idus Martias 44 av. J.-C."
    : "Examples: a. d. XII Kal. Ian. MMDCCLXXIX A.V.C. · ante diem tertium Nonas Maias · pridie Idus Martias 44 BCE · Kalendis Ianuariis 2027 · a. d. bis VI Kal. Mart. MMXXVIII A.D.";
  const [text, setText] = useState(props.arguments.romanDate ?? props.fallbackText ?? "");
  const [showingDetail, setShowingDetail] = useState(false);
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
  const modern = r ? formatCivilDate(r.civil, true, options.translationLanguage) : "";

  return (
    <List
      searchText={text}
      onSearchTextChange={setText}
      searchBarPlaceholder={
        french
          ? "Date romaine, par exemple a. d. XII Kal. Ian. MMDCCLXXIX A.V.C."
          : "Roman date, e.g. a. d. XII Kal. Ian. MMDCCLXXIX A.V.C."
      }
      isShowingDetail={showingDetail && !!r}
      filtering={false}
    >
      {!r && !state.error && (
        <List.EmptyView
          icon={Icon.Calendar}
          title={french ? "Saisis une date romaine" : "Enter a Roman date"}
          description={HINT}
        />
      )}
      {state.error && <ErrorItem message={state.error} hint={HINT} />}
      {r && (
        <>
          <List.Section title={french ? "Date civile" : "Civil Date"}>
            <List.Item
              icon={{ source: Icon.Calendar, tintColor: Color.Green }}
              title={modern}
              subtitle={
                r.yearAssumed
                  ? french
                    ? "année omise, année en cours utilisée"
                    : "year omitted, using current year"
                  : undefined
              }
              accessories={[
                ...(r.weekdayMismatch
                  ? [
                      {
                        tag: {
                          value: french ? "jour de la semaine différent" : "weekday mismatch",
                          color: Color.Orange,
                        },
                      },
                    ]
                  : []),
                { text: isoDate(r.civil) },
              ]}
              actions={
                <ActionPanel>
                  <Action.CopyToClipboard
                    title="Copy Date"
                    content={formatCivilDate(r.civil, false, options.translationLanguage)}
                  />
                  <Action.CopyToClipboard title="Copy ISO Date (Proleptic Gregorian)" content={isoDate(r.civil)} />
                  <Action.Paste
                    title="Paste Date"
                    content={formatCivilDate(r.civil, false, options.translationLanguage)}
                  />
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
                  markdown={`## ${modern}\n\n${french ? "Date julienne" : "Julian date"} · ${formatCivilDate(r.julian, false, options.translationLanguage)}\n\n*${r.roman.full.join("<br>")}*`}
                />
              }
            />
          </List.Section>
          <RomanResultSections
            result={r.roman}
            title={french ? "Forme canonique" : "Canonical Form"}
            showingDetail={showingDetail}
            onToggleDetail={() => setShowingDetail((v) => !v)}
          />
        </>
      )}
    </List>
  );
}
