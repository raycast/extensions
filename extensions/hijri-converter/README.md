# Hijri Converter

Convert dates, check today's Hijri date, and track upcoming Islamic days in Raycast for macOS. All calculations work offline.

## Convert a date

Run **Convert Hijri to Gregorian** or **Convert Gregorian to Hijri**. Choose the day and month and type the year using Latin, Arabic or Persian digits. The preview shows the converted date and the calendar used.

- **⌘↵** copies the preview. **⌘R** returns to today.
- Changing to a shorter month selects its last day and shows an adjustment notice. Switching back restores the original day unless you chose another.
- **Show Today's Date** shows both dates and the next observance. Use **⌘⇧H** for Hijri, **⌘G** for Gregorian, or **⌘C** for both. Numeric formats are in the action panel.

## Islamic Days

Search by date or name, including Arabic and Turkish keywords. The list shows the next occurrence of Islamic New Year, Ashura, Mawlid, the start of Ramadan, Laylat al-Qadr, Eid al-Fitr, the Day of Arafah and Eid al-Adha. **View Hijri Calendar** highlights these events in the next 14 days.

Press **Return** to copy an event and both dates. **Add to Calendar** opens an all-day iCalendar file in Apple Calendar. Choose a calendar and confirm the import there. The extension does not read your calendar or require an account.

Dates can vary with local announcements. Evening entries use the civil date of sunset. Mawlid marks the evening leading into 12 Rabi al-Awwal. Laylat al-Qadr is a reminder for the commonly observed 27th night, beginning at sunset on 26 Ramadan. Check local guidance for observance.

## Calendar settings

Choose **Change Calendar** in the action panel. The preference applies to both converters, the 14-day view, Islamic Days, Today, the widget and the menu bar.

- **Umm al-Qura** is the default. The [conversion library](https://www.npmjs.com/package/hijri-converter) supplies month starts for 1356–1500 AH.
- **Diyanet (Türkiye)** uses month starts from the [Diyanet annual tables](https://vakithesaplama.diyanet.gov.tr/icerik.php?icerik=154) from January 4, 2022 through November 30, 2035. For other dates the extension falls back to Umm al-Qura where available.
- Outside those tables the converter labels the result **Civil estimate**. Gregorian dates before July 19, 622 in the proleptic Gregorian calendar precede 1 AH and are rejected.

## Widget and menu bar

Open **Manage Widgets** and choose **Hijri Date** to see today's date and the next countdown in Raycast. Select the widget to open Islamic Days. **Show Hijri Date in Menu Bar** gives quick access to both dates and the converters. Both refresh every 15 minutes using the Mac's local date.

## Development

Use Node.js 22.22.2 or newer and npm. Run `npm ci`, `npm test`, `npm run lint` and `npm run build -- -e dist`. Use `npm run dev` for live development.
