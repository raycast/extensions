# Multi-Calendar Widget — Architecture & Design Guide

این سند معماری فعلی اکستنشن چندتقویمی ریکست (`multi-calendar-widget`) را پس از ماژولارسازی `src/utils/` و آماده‌سازی برای **v1.0** روی macOS و Windows مستند می‌کند.

---

## ۱. ساختار ماژولار `src/utils/`

فایل بزرگ قبلی `src/utils/date.ts` (۲۵۱۱ خط) به ماژول‌های تخصصی تقسیم شده و خود `date.ts` به‌عنوان facade همه توابع و تایپ‌ها را دوباره export می‌کند:

| فایل | مسئولیت |
| :--- | :--- |
| `src/utils/types.ts` | تایپ‌های مشترک و توابع `sanitize*` (شامل `sanitizeWidgetClickAction` و `sanitizeCardFont`) برای جلوگیری از کرش روی تنظیمات نامعتبر |
| `src/utils/themes.ts` | پالت‌های فصلی (`SEASONAL_PALETTES`)، حل تم (`resolveEffectiveTheme`)، فونت کارت‌ها (`resolveCardFontFamily` با پیش‌فرض `Vazirmatn / IRANSans` و فونت‌های عربی)، `buildAnalogClockSvg` و `buildBigDayBadgeSvg` |
| `src/utils/i18n.ts` | نام ماه‌ها و روزهای هفته (`en` / `fa` / `ar`)، تبدیل ارقام و `Auto (Match Calendar)`، ایزوله‌سازی BiDi (`RLI/PDI` و `LRI/PDI`) و موتور اولویت‌دار `fitPrioritizedSegments` / `truncateLogical` |
| `src/utils/calendars.ts` | محاسبات تقویم شمسی، قمری (ام‌القری) و میلادی با `timeZone: "UTC"`، `getLocalTodayUtcNoon()` و `buildCopyFormatVariants` |
| `src/utils/holidays.ts` | دیتاست تعطیلات آفلاین ۱۰ کشور (`IR`, `SA`, `EG`, `IQ`, `JO`, `AE`, `QA`, `KW`, `US`, `GB`) به‌علاوه `iran-holidays.json` (۱۴۰۳–۱۴۰۶) |
| `src/utils/holiday-cache.ts` | کش محلی `LocalStorage` و همگام‌سازی اختیاری آنلاین Nager.Date برای `EG`, `IQ`, `US`, `GB` (پیش‌فرض خاموش) |
| `src/utils/date.ts` | facade اصلی و تابع `generateMultiCalendarMonth` |

---

## ۲. شش چهره ویجت (`src/widgets/today-date.tsx`)

- **اکشن کلیک و کپی:** قابل تنظیم از طریق `widgetClickAction` (`View Calendar` پیش‌فرض، `Show Today's Date`، یا `Copy`). کپی با `Clipboard.copy` انجام می‌شود تا ریکست بسته نشود و پیام کوتاه `✅ Copied!` به‌مدت ۱.۸ ثانیه نمایش داده شود.
- **منوی کلیک‌راست تمیز:** بدون اکشن‌های تکراری سطح کانتینر و بدون گزینه تکراری تنظیمات اکستنشن.

| چهره (`widgetFace`) | کامپوننت | ویژگی کلیدی |
| :--- | :--- | :--- |
| **`status`** (پیش‌فرض) | `Widget.Stats` (۱ آیتم) | تاریخ عددی برجسته بدون رینگ + عنوان تک‌خطی اولویت‌دار + تولتیپ چندخطی |
| **`hero`** | `Widget.Stats` | عدد روز بزرگ بدون رینگ + نمایش روز هفته، روز، ماه و سال در خط پایین |
| **`stats`** | `Widget.Stats` | رینگ پیشرفت سال برای هر تقویم؛ در حالت تک‌تقویم یک کارت درصد پیشرفت سال اضافه می‌شود |
| **`tiles`** | `Widget.Gauges` (`Ring`) | امروز با ساعت عقربه‌ای زنده SVG (بدون ساعت دیجیتال) و ۳ روز آینده با بج بزرگ و بولد عدد روز |
| **`week`** | `Widget.List` (`Rows`) | ۷ روز هفته جاری با نشانگر تمیز سبز (امروز) و قرمز (تعطیل/پایان هفته) و تولتیپ کامل |
| **`rows`** | `Widget.List` (`Rows`) | ردیف‌های فشرده برای ۱ تا ۳ تقویم با BiDi امن، حالت اختیاری `Minimal Rows` و تولتیپ کامل |

---

## ۳. فرمان‌ها (`src/current-date.tsx` و `src/calendar-view.tsx`)

- **`Show Today's Date`:** نمایش لیست یا کارت‌های SVG با زیرمنوی `Copy Formats` (`/`، `-`، `.`، `DD/MM/YYYY`، `MM/DD/YYYY` و کامل).
- **`View Calendar`:** پنج نمای همگام (`Monthly Card`، `3-Month`، `7-Column Grid`، `Split-Pane`، `Day List`) به‌همراه پنل جانبی مناسبات ماه/فصل (`Cmd+M` / `Ctrl+M` در نماهای ماهانه و ۳ ماهه) و زیرمنوی `Copy Formats`.

---

## ۴. اولویت‌بندی متن فارسی/عربی (RTL) و تایم‌زون

- **جلوگیری از برش از ابتدای جمله در RTL:** استفاده از ایزوله‌سازی Unicode (`\u2067...\u2069` و `\u2066...\u2069`) همراه با `fitPrioritizedSegments`:
  1. اولویت ۱ (الزامی): روز، ماه و روز هفته تقویم اصلی.
  2. اولویت ۲ (اختیاری): مناسبت/تعطیلی/پایان هفته (فقط اگر کامل جا شود).
  3. اولویت ۳+ (اختیاری): تاریخ تقویم‌های دوم و سوم (فقط اگر اولویت‌های بالاتر جا شده باشند).
- **تایم‌زون:** روز محلی از سیستم‌عامل (Windows / macOS) خوانده شده و روی ساعت `12:00 UTC` ساخته می‌شود. همه `Intl.DateTimeFormat` ها دارای `timeZone: "UTC"` هستند تا در هیچ تایم‌زونی تاریخ شیفت نخورد.

---

## ۵. تست، بیلد و اجرا

```bash
npm ci
npm test
npm run lint
npm run build
npm run dev
```
