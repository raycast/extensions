import {
  ActionPanel,
  Action,
  Form,
  Clipboard,
  showHUD,
  popToRoot,
  showToast,
  Toast,
  Icon,
  openExtensionPreferences,
  Keyboard,
} from "@raycast/api";
import { showFailureToast } from "@raycast/utils";
import { useState } from "react";
import { selectedCalendar } from "./preferences";
import {
  HIJRI_MONTHS,
  GREGORIAN_MONTHS,
  calendarLabel,
  convertGregorianToHijri,
  convertHijriToGregorian,
  formatGregorianDate,
  formatHijriDate,
  getDayName,
  getGregorianDaysInMonth,
  getHijriDaysInMonth,
  getTodayGregorian,
  isValidYear,
  parseYear,
} from "./utils";

export function DateConverter({ fromHijri }: { fromHijri: boolean }) {
  const calendar = selectedCalendar();
  const today = getTodayGregorian();
  const initial = fromHijri ? convertGregorianToHijri(today, calendar) : today;
  const [yearText, setYear] = useState(String(initial.year));
  const [month, setMonth] = useState(initial.month);
  const [requestedDay, setDay] = useState(initial.day);
  const year = parseYear(yearText);
  const months = fromHijri ? HIJRI_MONTHS : GREGORIAN_MONTHS;
  // Preserve the user's choice while typing a year or moving through a shorter month.
  const limit = isValidYear(year)
    ? fromHijri
      ? getHijriDaysInMonth(year, month, calendar)
      : getGregorianDaysInMonth(year, month)
    : fromHijri
      ? 30
      : 31;
  const day = Math.min(requestedDay, limit);
  let result = "",
    weekday = "",
    source = "",
    error = "";
  if (!isValidYear(year)) {
    error = "Enter a positive whole year within the supported range";
  } else {
    try {
      const input = { year, month, day };
      const hijri = fromHijri ? input : convertGregorianToHijri(input, calendar);
      const gregorian = fromHijri ? convertHijriToGregorian(input, calendar) : input;
      result = fromHijri ? formatGregorianDate(gregorian) : formatHijriDate(hijri);
      source = calendarLabel(hijri, calendar);
      weekday = getDayName(gregorian);
    } catch (e) {
      error = e instanceof RangeError ? e.message : "Could not convert this date";
    }
  }

  async function submit() {
    if (error || !result) {
      await showToast({ style: Toast.Style.Failure, title: "Invalid Date", message: error });
      return false;
    }
    try {
      await Clipboard.copy(result);
      await showHUD(`${result} copied`);
      await popToRoot();
    } catch (copyError) {
      await showFailureToast(copyError, { title: "Could not copy date" });
    }
  }

  return (
    <Form
      actions={
        <ActionPanel>
          <Action.SubmitForm title="Convert & Copy" icon={Icon.Clipboard} onSubmit={submit} />
          <Action
            title="Reset to Today"
            icon={Icon.Calendar}
            shortcut={Keyboard.Shortcut.Common.Refresh}
            onAction={() => {
              setYear(String(initial.year));
              setMonth(initial.month);
              setDay(initial.day);
            }}
          />
          <Action title="Change Calendar" icon={Icon.Gear} onAction={openExtensionPreferences} />
        </ActionPanel>
      }
    >
      {/* Raycast otherwise sends day 1 when the selected option disappears. */}
      <Form.Dropdown
        key={limit}
        id={`day-${limit}`}
        title="Day"
        value={String(day)}
        onChange={(value) => setDay(Number(value))}
      >
        {Array.from({ length: limit }, (_, i) => (
          <Form.Dropdown.Item key={i} value={String(i + 1)} title={String(i + 1)} />
        ))}
      </Form.Dropdown>
      <Form.Dropdown id="month" title="Month" value={String(month)} onChange={(value) => setMonth(Number(value))}>
        {months.map((m) => (
          <Form.Dropdown.Item key={m.value} value={m.value} title={`${m.value} · ${m.name}`} keywords={[m.value]} />
        ))}
      </Form.Dropdown>
      <Form.TextField
        id="year"
        title={fromHijri ? "Year (AH)" : "Year (CE)"}
        value={yearText}
        onChange={setYear}
        error={error || undefined}
      />
      {result && (
        <>
          <Form.Separator />
          <Form.Description title={fromHijri ? "Gregorian" : "Hijri"} text={result} />
          <Form.Description title="Calendar" text={fromHijri ? source : `${source} · ${weekday}`} />
          {requestedDay > limit && (
            <Form.Description
              title="Day adjusted"
              text={`This month ends on day ${limit}. The date shown will be copied.`}
            />
          )}
        </>
      )}
    </Form>
  );
}
