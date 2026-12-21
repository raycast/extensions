import { Action, ActionPanel, Form, Icon, Keyboard, List, showToast, Toast, useNavigation } from "@raycast/api";
import { useMemo, useState } from "react";
import { RomanResultSections } from "./components/RomanResultList";
import { getRomanDateOptions, t, errorMessage } from "./lib/preferences";
import {
  ENGLISH_MONTHS,
  FRENCH_MONTHS,
  ENGLISH_WEEKDAYS,
  FRENCH_WEEKDAYS,
  NumeralStyle,
  RomanDateResult,
  toRomanDate,
  today,
  YearCounting,
} from "./lib/roman-calendar";

function ResultView({ result }: { result: RomanDateResult }) {
  const [showingDetail, setShowingDetail] = useState(true);
  return (
    <List navigationTitle={t("Roman Date", "Date romaine")} isShowingDetail={showingDetail}>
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
      return { error: t("Enter a complete date.", "Entre une date complète.") };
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
    defaults.language,
    defaults.macrons,
    defaults.grammar,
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
    else showToast({ style: Toast.Style.Failure, title: preview.error ?? t("Invalid date", "Date invalide") });
  }

  return (
    <Form
      navigationTitle={t("Roman Date Calculator", "Calculateur de date romaine")}
      actions={
        <ActionPanel>
          <Action.SubmitForm
            title={t("Show Roman Date", "Afficher la date romaine")}
            icon={Icon.Calendar}
            onSubmit={submit}
          />
          {preview.result && (
            <>
              <Action.CopyToClipboard
                title={t("Copy Abbreviated Date", "Copier la forme abrégée")}
                content={`${preview.result.abbreviated} ${preview.result.yearAbbreviated}`}
              />
              <Action.CopyToClipboard
                title={t("Copy All (nunc.ch Format)", "Copier tout (comme sur nunc.ch)")}
                content={preview.result.clipboardText}
                shortcut={Keyboard.Shortcut.Common.Copy}
              />
            </>
          )}
          <Action
            title={t("Today", "Aujourd'hui")}
            icon={Icon.Clock}
            shortcut={{ modifiers: ["cmd"], key: "t" }}
            onAction={setToday}
          />
        </ActionPanel>
      }
    >
      <Form.Description
        title="Date"
        text={
          preview.result
            ? (defaults.language === "en" ? ENGLISH_WEEKDAYS : FRENCH_WEEKDAYS)[preview.result.weekday]
            : "—"
        }
      />
      <Form.TextField id="day" title={t("Day", "Jour")} value={day} onChange={setDay} />
      <Form.Dropdown id="month" title={t("Month", "Mois")} value={month} onChange={setMonth}>
        {(defaults.language === "en" ? ENGLISH_MONTHS : FRENCH_MONTHS).map((name, i) => (
          <Form.Dropdown.Item key={name} value={String(i + 1)} title={name} />
        ))}
      </Form.Dropdown>
      <Form.TextField id="year" title={t("Year", "Année")} value={year} onChange={setYear} />
      <Form.Dropdown id="era" title={t("Era", "Ère")} value={era} onChange={(v) => setEra(v as "ce" | "bce")}>
        <Form.Dropdown.Item value="ce" title={t("Common Era (CE)", "de notre ère")} />
        <Form.Dropdown.Item value="bce" title={t("Before Common Era (BCE)", "avant notre ère")} />
      </Form.Dropdown>
      <Form.Separator />
      <Form.Dropdown
        id="yearCounting"
        title={t("Year Reckoning", "Compter les années")}
        value={yearCounting}
        onChange={(v) => setYearCounting(v as YearCounting)}
      >
        <Form.Dropdown.Item value="auc" title={t("Founding of Rome (A.V.C.)", "fondation de Rome (A.V.C.)")} />
        <Form.Dropdown.Item value="ad" title={t("Anno Domini (A.D.)", "notre ère (A.D.)")} />
      </Form.Dropdown>
      <Form.Dropdown
        id="numerals"
        title={t("Roman Numerals", "Chiffres romains")}
        value={numerals}
        onChange={(v) => setNumerals(v as NumeralStyle)}
      >
        <Form.Dropdown.Item value="subtractive" title={t("Subtractive (IV, IX)", "soustractifs (IV, IX)")} />
        <Form.Dropdown.Item value="additive" title={t("Additive (IIII, VIIII)", "additifs (IIII, VIIII)")} />
      </Form.Dropdown>
      <Form.Checkbox
        id="gregorianShift"
        title={t("Gregorian Adjustment", "Décalage grégorien")}
        label={t("Yes", "oui")}
        value={gregorianShift}
        onChange={setGregorianShift}
        info={t(
          "For dates in Geneva between 1582 and 1701, leave this off. Geneva adopted the Gregorian calendar in 1701.",
          "Pour une date genevoise entre 1582 et 1701 (passage au grégorien en 1701 seulement), laisse « non ».",
        )}
      />
      <Form.Separator />
      {preview.result ? (
        <>
          <Form.Description title={t("Capitals", "Capitales")} text={preview.result.capitals.join("\n")} />
          <Form.Description title="Latin" text={preview.result.full.join("\n")} />
          <Form.Description title={t("Translation", "Traduction")} text={preview.result.translation.join("\n")} />
          {preview.result.notes.length > 0 && (
            <Form.Description title={t("Notes", "Remarques")} text={preview.result.notes.join("\n\n")} />
          )}
        </>
      ) : (
        <Form.Description title={t("Error", "Erreur")} text={preview.error ?? ""} />
      )}
    </Form>
  );
}
