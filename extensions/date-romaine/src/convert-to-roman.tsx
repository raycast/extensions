import { LaunchProps, List } from "@raycast/api";
import { useMemo, useState } from "react";
import { ErrorItem, RomanResultSections } from "./components/RomanResultList";
import { getRomanDateOptions, t, errorMessage } from "./lib/preferences";
import { parseCivilDate, toRomanDate } from "./lib/roman-calendar";

export default function Command(props: LaunchProps<{ arguments: Arguments.ConvertToRoman }>) {
  const HINT = t(
    "Examples: today, tomorrow, 21/12/2026, 2026-12-21, 21 December 2026, 1 April, 21 April 753 BCE, 21 April -753, 21 April 1 A.V.C.",
    "Exemples : aujourd'hui, demain, 21/12/2026, 2026-12-21, 21 décembre 2026, 1er avril, 21 avril 753 av. J.-C., 21 avril -753, 21 avril 1 A.V.C.",
  );
  const [text, setText] = useState(props.arguments.date ?? props.fallbackText ?? "");
  const [showingDetail, setShowingDetail] = useState(false);
  const options = getRomanDateOptions();

  const state = useMemo(() => {
    try {
      return { result: toRomanDate(parseCivilDate(text), options) };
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

  return (
    <List
      navigationTitle={t("Convert to Roman Date", "Convertir en date romaine")}
      searchText={text}
      onSearchTextChange={setText}
      searchBarPlaceholder={t(
        "Civil date (DD/MM/YYYY), 15 March 44 BCE, tomorrow…",
        "Date moderne : 21/12/2026, 15 mars 44 av. J.-C., demain…",
      )}
      isShowingDetail={showingDetail && !!state.result}
      filtering={false}
    >
      {state.result ? (
        <RomanResultSections
          result={state.result}
          showingDetail={showingDetail}
          onToggleDetail={() => setShowingDetail((v) => !v)}
        />
      ) : (
        <ErrorItem message={state.error ?? t("Unrecognized date", "Date non reconnue")} hint={HINT} />
      )}
    </List>
  );
}
