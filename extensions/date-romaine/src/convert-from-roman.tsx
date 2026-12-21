import { Action, ActionPanel, Color, Icon, LaunchProps, List } from "@raycast/api";
import { useMemo, useState } from "react";
import { ErrorItem, RomanResultSections } from "./components/RomanResultList";
import { getRomanDateOptions, t, formatCivilDate, errorMessage } from "./lib/preferences";
import { isoDate, fromRomanDate } from "./lib/roman-calendar";

export default function Command(props: LaunchProps<{ arguments: Arguments.ConvertFromRoman }>) {
  const HINT = t(
    "Examples: a. d. XII Kal. Ian. MMDCCLXXIX A.V.C. · ante diem tertium Nonas Maias · pridie Idus Martias 44 BCE · Kalendis Ianuariis 2027 · a. d. bis VI Kal. Mart. MMXXVIII A.D.",
    "Exemples : a. d. XII Kal. Ian. MMDCCLXXIX A.V.C. · ante diem tertium Nonas Maias · pridie Idus Martias 44 av. J.-C. · Kalendis Ianuariis 2027 · a. d. bis VI Kal. Mart. MMXXVIII A.D.",
  );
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
    options.language,
    options.macrons,
    options.grammar,
  ]);

  const r = state.result;
  const modern = r ? formatCivilDate(r.civil, true) : "";

  return (
    <List
      navigationTitle={t("Convert from Roman Date", "Convertir une date romaine")}
      searchText={text}
      onSearchTextChange={setText}
      searchBarPlaceholder={t(
        "Roman date, e.g. a. d. XII Kal. Ian. MMDCCLXXIX A.V.C.",
        "Date romaine : a. d. XII Kal. Ian. MMDCCLXXIX A.V.C.",
      )}
      isShowingDetail={showingDetail && !!r}
      filtering={false}
    >
      {!r && !state.error && (
        <List.EmptyView
          icon={Icon.Calendar}
          title={t("Enter a Roman date", "Tape une date romaine")}
          description={HINT}
        />
      )}
      {state.error && <ErrorItem message={state.error} hint={HINT} />}
      {r && (
        <>
          <List.Section title={t("Civil Date", "Date moderne")}>
            <List.Item
              icon={{ source: Icon.Calendar, tintColor: Color.Green }}
              title={modern}
              subtitle={
                r.yearAssumed ? t("year omitted, using current year", "année non écrite : année en cours") : undefined
              }
              accessories={[
                ...(r.weekdayMismatch
                  ? [{ tag: { value: t("weekday mismatch", "jour de la semaine différent"), color: Color.Orange } }]
                  : []),
                { text: isoDate(r.civil) },
              ]}
              actions={
                <ActionPanel>
                  <Action.CopyToClipboard title={t("Copy Date", "Copier la date")} content={formatCivilDate(r.civil)} />
                  <Action.CopyToClipboard
                    title={t("Copy ISO Date (Proleptic Gregorian)", "Copier au format ISO (grégorien proleptique)")}
                    content={isoDate(r.civil)}
                  />
                  <Action.Paste title={t("Paste Date", "Coller la date")} content={formatCivilDate(r.civil)} />
                  <Action
                    title={
                      showingDetail ? t("Hide Details", "Masquer le détail") : t("Show Details", "Afficher le détail")
                    }
                    icon={Icon.Sidebar}
                    shortcut={{ modifiers: ["cmd"], key: "d" }}
                    onAction={() => setShowingDetail((v) => !v)}
                  />
                </ActionPanel>
              }
              detail={
                <List.Item.Detail
                  markdown={`## ${modern}\n\n${t("Julian date", "Date julienne")} · ${formatCivilDate(r.julian)}\n\n*${r.roman.full.join("<br>")}*`}
                />
              }
            />
          </List.Section>
          <RomanResultSections
            result={r.roman}
            title={t("Canonical Form", "Forme canonique")}
            showingDetail={showingDetail}
            onToggleDetail={() => setShowingDetail((v) => !v)}
          />
        </>
      )}
    </List>
  );
}
