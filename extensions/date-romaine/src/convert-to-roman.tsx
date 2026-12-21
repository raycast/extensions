import { LaunchProps, List } from "@raycast/api";
import { useMemo, useState } from "react";
import { ErrorItem, RomanResultSections } from "./components/RomanResultList";
import { getRomanDateOptions, errorMessage } from "./lib/preferences";
import { parseCivilDate, toRomanDate } from "./lib/roman-calendar";

export default function Command(props: LaunchProps<{ arguments: Arguments.ConvertToRoman }>) {
  const HINT =
    "Examples: today, tomorrow, 21/12/2026, 2026-12-21, 21 December 2026, 1 April, 21 April 753 BCE, 21 April -753, 21 April 1 A.V.C.";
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
    options.macrons,
    options.grammar,
    options.translationLanguage,
  ]);

  return (
    <List
      searchText={text}
      onSearchTextChange={setText}
      searchBarPlaceholder="Civil date (DD/MM/YYYY), 15 March 44 BCE, tomorrow…"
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
