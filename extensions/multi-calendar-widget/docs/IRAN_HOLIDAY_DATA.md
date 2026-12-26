# Iranian holiday data

`src/utils/iran-holidays.json` contains dated public holidays and observances in Solar Hijri years 1403–1406. The application looks up these dates locally. For years without a published annual file, the existing recurring rules provide estimated holidays. Weekly days off are calculated independently.

## Sources and coverage

- 1403–1405: [FarsiUI Iran calendar](https://farsiui.ir/calendar), derived from the [University of Tehran Calendar Center](https://calendar.ut.ac.ir/Fa/). The JSON was taken from [revision b75252f6](https://github.com/MiladJoodi/FarsiUI/tree/b75252f6dc02ca6b2f1cb80c953c5fcb95fb166c/calendar/years). The source contains national and religious public holidays, plus observances with varying completeness by year.
- 1406: public holiday dates manually transcribed with brief labels from the [published official calendar (PDF mirror)](https://kargozin.com/wp-content/uploads/2026/11/%D8%AA%D9%82%D9%88%DB%8C%D9%85-%D8%B1%D8%B3%D9%85%DB%8C-%D8%B3%D8%A7%D9%84-1406-%D9%87%D8%AC%D8%B1%DB%8C-%D8%B4%D9%85%D8%B3%DB%8C.pdf). The 1406 entry also includes a selection of common observances; it does not contain the full observance appendix.

## Annual updates

1. Obtain the published official calendar for the new Solar Hijri year.
2. Verify public holiday dates and names against the day tables, including overlapping solar and lunar holidays.
3. Add a new year to `iran-holidays.json`. Record `date` as `YYYY-MM-DD` in Solar Hijri, `title` in Persian, `isHoliday`, and `isLunar` for lunar-linked events. Set `holidaysComplete` only once the full published public holiday list is verified.
4. Validate the date keys and build the extension. The data ships with the extension; users do not need a separate API key or connection to load it.

The Hijri offset applies to lunar-linked events. The annual public holiday list takes precedence over recurring holiday estimates for covered years.

## FarsiUI license notice

The following is retained from the source repository's `LICENSE.md` at the revision above.

MIT License

Copyright (c) 2023 shadcn

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
