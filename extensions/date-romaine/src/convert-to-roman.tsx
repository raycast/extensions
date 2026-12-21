import { LaunchProps, List } from "@raycast/api";
import { useMemo, useState } from "react";
import { ErrorItem, RomanResultSections } from "./components/RomanResultList";
import { getRomanDateOptions, errorMessage } from "./lib/preferences";
import { parseCivilDate, toRomanDate } from "./lib/roman-calendar";

export default function Command(props: LaunchProps<{ arguments: Arguments.ConvertToRoman }>) {
  const options = getRomanDateOptions();
  const french = options.translationLanguage === "fr";
  const HINT = french
    ? "Exemples : aujourd'hui, demain, 21/12/2026, 21 décembre 2026, 21 avril 753 av. J.-C."
    : "Examples: today, tomorrow, 21/12/2026, 2026-12-21, 21 December 2026, 1 April, 21 April 753 BCE, 21 April -753, 21 April 1 A.V.C.";
  const [text, setText] = useState(props.arguments.date ?? props.fallbackText ?? "");
  const [showingDetail, setShowingDetail] = useState(false);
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
    options.macrons,
    options.grammar,
    options.translationLanguage,
  ]);

  return (
    <List
      searchText={text}
      onSearchTextChange={setText}
      searchBarPlaceholder={
        french
          ? "Date civile (JJ/MM/AAAA), 15 mars 44 av. J.-C., demain…"
          : "Civil date (DD/MM/YYYY), 15 March 44 BCE, tomorrow…"
      }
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
        <ErrorItem message={state.error ?? "Unrecognized date"} hint={HINT} />
      )}
    </List>
  );
}
