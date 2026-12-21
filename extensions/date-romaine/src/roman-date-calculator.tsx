import { Action, ActionPanel, Form, Icon, Keyboard, List, showToast, Toast, useNavigation } from "@raycast/api";
import { useMemo, useState } from "react";
import { RomanResultSections } from "./components/RomanResultList";
import { getRomanDateOptions, errorMessage } from "./lib/preferences";
import {
  ENGLISH_MONTHS,
  FRENCH_MONTHS,
  NumeralStyle,
  RomanDateResult,
  toRomanDate,
  today,
  YearCounting,
} from "./lib/roman-calendar";

function ResultView({ result }: { result: RomanDateResult }) {
  const [showingDetail, setShowingDetail] = useState(true);
  return (
    <List navigationTitle="Roman Date" isShowingDetail={showingDetail}>
      <RomanResultSections
        result={result}
        showingDetail={showingDetail}
        onToggleDetail={() => setShowingDetail((v) => !v)}
      />
    </List>
  );
}

export default function Command() {
  const { push } = useNavigation();
  const defaults = getRomanDateOptions();
  const now = today();

  const [day, setDay] = useState(String(now.day));
  const [month, setMonth] = useState(String(now.month));
  const [year, setYear] = useState(String(now.year));
  const [era, setEra] = useState<"ce" | "bce">("ce");
  const [yearCounting, setYearCounting] = useState<YearCounting>(defaults.yearCounting);
  const [numerals, setNumerals] = useState<NumeralStyle>(defaults.numerals);
  const [gregorianShift, setGregorianShift] = useState(defaults.gregorianShift);

  const preview = useMemo(() => {
    const y = Number(year);
    const d = Number(day);
    if (!/^\d+$/.test(year.trim()) || !/^\d+$/.test(day.trim()) || !Number.isInteger(y) || !Number.isInteger(d))
      return { error: "Enter a complete date." };
    try {
      return {
        result: toRomanDate(
          { year: era === "bce" ? -Math.abs(y) : y, month: Number(month), day: d },
          { ...defaults, yearCounting, numerals, gregorianShift },
        ),
      };
    } catch (e) {
      return { error: errorMessage(e) };
    }
  }, [
    day,
    month,
    year,
    era,
    yearCounting,
    numerals,
    gregorianShift,
    defaults.macrons,
    defaults.grammar,
    defaults.translationLanguage,
  ]);

  function setToday() {
    const t = today();
    setDay(String(t.day));
    setMonth(String(t.month));
    setYear(String(t.year));
    setEra("ce");
  }

  function submit() {
    if (preview.result) push(<ResultView result={preview.result} />);
    else showToast({ style: Toast.Style.Failure, title: preview.error ?? "Invalid date" });
  }

  return (
    <Form
      actions={
        <ActionPanel>
          <Action.SubmitForm title="Show Roman Date" icon={Icon.Calendar} onSubmit={submit} />
          {preview.result && (
            <>
              <Action.CopyToClipboard
                title="Copy Abbreviated Date"
                content={`${preview.result.abbreviated} ${preview.result.yearAbbreviated}`}
              />
              <Action.CopyToClipboard
                title="Copy All (nunc.ch Format)"
                content={preview.result.clipboardText}
                shortcut={Keyboard.Shortcut.Common.Copy}
              />
            </>
          )}
          <Action title="Today" icon={Icon.Clock} shortcut={{ modifiers: ["cmd"], key: "t" }} onAction={setToday} />
        </ActionPanel>
      }
    >
      <Form.Description title="Date" text={preview.result ? preview.result.weekdayNames : "—"} />
      <Form.TextField id="day" placeholder="21" title="Day" value={day} onChange={setDay} />
      <Form.Dropdown id="month" title="Month" value={month} onChange={setMonth}>
        {(defaults.translationLanguage === "fr" ? FRENCH_MONTHS : ENGLISH_MONTHS).map((name, i) => (
          <Form.Dropdown.Item key={name} value={String(i + 1)} title={name} />
        ))}
      </Form.Dropdown>
      <Form.TextField id="year" placeholder="2026" title="Year" value={year} onChange={setYear} />
      <Form.Dropdown id="era" title="Era" value={era} onChange={(v) => setEra(v as "ce" | "bce")}>
        <Form.Dropdown.Item value="ce" title="Common Era (CE)" />
        <Form.Dropdown.Item value="bce" title="Before Common Era (BCE)" />
      </Form.Dropdown>
      <Form.Separator />
      <Form.Dropdown
        id="yearCounting"
        title="Year Reckoning"
        value={yearCounting}
        onChange={(v) => setYearCounting(v as YearCounting)}
      >
        <Form.Dropdown.Item value="auc" title="Founding of Rome (A.V.C.)" />
        <Form.Dropdown.Item value="ad" title="Anno Domini (A.D.)" />
      </Form.Dropdown>
      <Form.Dropdown
        id="numerals"
        title="Roman Numerals"
        value={numerals}
        onChange={(v) => setNumerals(v as NumeralStyle)}
      >
        <Form.Dropdown.Item value="subtractive" title="Subtractive (IV, IX)" />
        <Form.Dropdown.Item value="additive" title="Additive (IIII, VIIII)" />
      </Form.Dropdown>
      <Form.Checkbox
        id="gregorianShift"
        title="Gregorian Adjustment"
        label="Yes"
        value={gregorianShift}
        onChange={setGregorianShift}
        info="For dates in Geneva between 1582 and 1701, leave this off. Geneva adopted the Gregorian calendar in 1701."
      />
      <Form.Separator />
      {preview.result ? (
        <>
          <Form.Description title="Capitals" text={preview.result.capitals.join("\n")} />
          <Form.Description title="Latin" text={preview.result.full.join("\n")} />
          <Form.Description
            title={defaults.translationLanguage === "fr" ? "Traduction" : "Translation"}
            text={preview.result.translation.join("\n")}
          />
          {preview.result.notes.length > 0 && (
            <Form.Description
              title={defaults.translationLanguage === "fr" ? "Remarques" : "Notes"}
              text={preview.result.notes.join("\n\n")}
            />
          )}
        </>
      ) : (
        <Form.Description title="Error" text={preview.error ?? ""} />
      )}
    </Form>
  );
}
