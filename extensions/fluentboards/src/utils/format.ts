import { tr } from "./i18n";

export function pad2(n: number): string {
  return String(n).padStart(2, "0");
}

export function formatDateYMD(date: Date): string {
  return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}`;
}

export function formatDateTime(date: Date | null | undefined): string | null {
  if (!date) return null;
  return `${formatDateYMD(date)} ${pad2(date.getHours())}:${pad2(date.getMinutes())}:00`;
}

export function formatTimeHM(date: Date): string {
  return `${pad2(date.getHours())}:${pad2(date.getMinutes())}`;
}

export function formatElapsed(ms: number): string {
  const totalSec = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(totalSec / 3600);
  const m = Math.floor((totalSec % 3600) / 60);
  const s = totalSec % 60;
  if (h > 0) {
    return `${h}:${pad2(m)}:${pad2(s)}`;
  }
  return `${pad2(m)}:${pad2(s)}`;
}

export function formatMinutes(totalMinutes: number): string {
  const mins = Math.max(0, Math.round(totalMinutes));
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  if (h > 0 && m > 0) return `${h}h ${m}m`;
  if (h > 0) return `${h}h`;
  return `${m}m`;
}

export function formatMinutesShort(totalMinutes: number): string {
  const mins = Math.max(0, Math.round(totalMinutes));
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  if (h > 0 && m > 0) return `${h}h${m}m`;
  if (h > 0) return `${h}h`;
  return `${m}m`;
}

export function stripHtml(html?: string | null): string {
  if (!html) return "";
  return html
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/(p|div|li|h[1-6])>/gi, "\n")
    .replace(/<[^>]+>/g, "")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

const PARTIAL_BLOCKS = ["", "▏", "▎", "▍", "▌", "▋", "▊", "▉"];

export function renderBar(value: number, max: number, width = 18): string {
  if (max <= 0 || value <= 0) return "░".repeat(Math.min(width, 6));
  const exact = (value / max) * width;
  const full = Math.floor(exact);
  const fracIdx = Math.round((exact - full) * 7);
  const bar =
    "█".repeat(Math.min(width, full)) +
    (full < width ? (PARTIAL_BLOCKS[fracIdx] ?? "") : "");
  return bar || "▏";
}

export function truncate(str: string, maxLen: number): string {
  if (str.length <= maxLen) return str;
  return `${str.slice(0, Math.max(1, maxLen - 1))}…`;
}

export type DateRangePreset =
  "today" | "last7" | "last30" | "thisMonth" | "lastMonth";

export const DATE_RANGE_PRESETS: {
  value: DateRangePreset;
  en: string;
  zh: string;
}[] = [
  { value: "today", en: "Today", zh: "今天" },
  { value: "last7", en: "Last 7 Days", zh: "最近 7 天" },
  { value: "last30", en: "Last 30 Days", zh: "最近 30 天" },
  { value: "thisMonth", en: "This Month", zh: "本月" },
  { value: "lastMonth", en: "Last Month", zh: "上月" },
];

export function getDateRangePresets(): {
  value: DateRangePreset;
  label: string;
}[] {
  return DATE_RANGE_PRESETS.map((p) => ({
    value: p.value,
    label: tr(p.en, p.zh),
  }));
}

export function getDateRange(preset: DateRangePreset): {
  start: string;
  end: string;
  label: string;
} {
  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  let start = today;
  let end = today;

  switch (preset) {
    case "today":
      break;
    case "last7":
      start = new Date(today);
      start.setDate(today.getDate() - 6);
      break;
    case "last30":
      start = new Date(today);
      start.setDate(today.getDate() - 29);
      break;
    case "thisMonth":
      start = new Date(today.getFullYear(), today.getMonth(), 1);
      break;
    case "lastMonth":
      start = new Date(today.getFullYear(), today.getMonth() - 1, 1);
      end = new Date(today.getFullYear(), today.getMonth(), 0);
      break;
  }

  const presetMeta = DATE_RANGE_PRESETS.find((p) => p.value === preset);
  return {
    start: formatDateYMD(start),
    end: formatDateYMD(end),
    label: presetMeta ? tr(presetMeta.en, presetMeta.zh) : preset,
  };
}

export type LabelColorGroup = "soft" | "bold" | "strong";

export interface LabelColorPreset {
  preset: string;
  en: string;
  zh: string;
  group: LabelColorGroup;
  value: string; // hex preview color
}

export function getLabelColorTitle(c: LabelColorPreset): string {
  return tr(c.en, c.zh);
}

export function getLabelColorGroupTitle(group: LabelColorGroup): string {
  switch (group) {
    case "bold":
      return tr("Bold", "标准 (Bold)");
    case "soft":
      return tr("Soft", "柔和 (Soft)");
    case "strong":
      return tr("Strong", "深色 (Strong)");
  }
}

// Official FluentBoards 30 theme-aware label color presets (exact 6x5 web grid order)
export const LABEL_COLOR_PALETTE: LabelColorPreset[] = [
  // Row 1: soft (warm/primary)
  {
    preset: "green-soft",
    en: "Soft Green",
    zh: "浅绿",
    group: "soft",
    value: "#baf3db",
  },
  {
    preset: "yellow-soft",
    en: "Soft Yellow",
    zh: "浅黄",
    group: "soft",
    value: "#f8e6a0",
  },
  {
    preset: "orange-soft",
    en: "Soft Orange",
    zh: "浅橙",
    group: "soft",
    value: "#fedec8",
  },
  {
    preset: "red-soft",
    en: "Soft Red",
    zh: "浅红",
    group: "soft",
    value: "#ffd5d2",
  },
  {
    preset: "purple-soft",
    en: "Soft Purple",
    zh: "浅紫",
    group: "soft",
    value: "#dfd8fd",
  },
  // Row 2: bold (warm/primary)
  {
    preset: "green-bold",
    en: "Green",
    zh: "绿色",
    group: "bold",
    value: "#4bce97",
  },
  {
    preset: "yellow-bold",
    en: "Yellow",
    zh: "黄色",
    group: "bold",
    value: "#e2b203",
  },
  {
    preset: "orange-bold",
    en: "Orange",
    zh: "橙色",
    group: "bold",
    value: "#fea362",
  },
  {
    preset: "red-bold",
    en: "Red",
    zh: "红色",
    group: "bold",
    value: "#f87168",
  },
  {
    preset: "purple-bold",
    en: "Purple",
    zh: "紫色",
    group: "bold",
    value: "#9f8fef",
  },
  // Row 3: strong (warm/primary)
  {
    preset: "green-strong",
    en: "Strong Green",
    zh: "深绿",
    group: "strong",
    value: "#1f845a",
  },
  {
    preset: "yellow-strong",
    en: "Strong Yellow",
    zh: "深黄",
    group: "strong",
    value: "#7f5f01",
  },
  {
    preset: "orange-strong",
    en: "Strong Orange",
    zh: "深橙",
    group: "strong",
    value: "#a54800",
  },
  {
    preset: "red-strong",
    en: "Strong Red",
    zh: "深红",
    group: "strong",
    value: "#ae2e24",
  },
  {
    preset: "purple-strong",
    en: "Strong Purple",
    zh: "深紫",
    group: "strong",
    value: "#5e4db2",
  },
  // Row 4: soft (cool/neutral)
  {
    preset: "blue-soft",
    en: "Soft Blue",
    zh: "浅蓝",
    group: "soft",
    value: "#cce0ff",
  },
  {
    preset: "sky-soft",
    en: "Soft Sky",
    zh: "浅天蓝",
    group: "soft",
    value: "#c6edfb",
  },
  {
    preset: "lime-soft",
    en: "Soft Lime",
    zh: "浅草绿",
    group: "soft",
    value: "#d3f1a7",
  },
  {
    preset: "pink-soft",
    en: "Soft Pink",
    zh: "浅粉",
    group: "soft",
    value: "#fdd0ec",
  },
  {
    preset: "gray-soft",
    en: "Soft Gray",
    zh: "浅灰",
    group: "soft",
    value: "#dcdfe4",
  },
  // Row 5: bold (cool/neutral)
  {
    preset: "blue-bold",
    en: "Blue",
    zh: "蓝色",
    group: "bold",
    value: "#579dff",
  },
  {
    preset: "sky-bold",
    en: "Sky",
    zh: "天蓝",
    group: "bold",
    value: "#6cc3e0",
  },
  {
    preset: "lime-bold",
    en: "Lime",
    zh: "草绿",
    group: "bold",
    value: "#94c748",
  },
  {
    preset: "pink-bold",
    en: "Pink",
    zh: "粉色",
    group: "bold",
    value: "#e774bb",
  },
  {
    preset: "gray-bold",
    en: "Gray",
    zh: "灰色",
    group: "bold",
    value: "#8590a2",
  },
  // Row 6: strong (cool/neutral)
  {
    preset: "blue-strong",
    en: "Strong Blue",
    zh: "深蓝",
    group: "strong",
    value: "#0c66e4",
  },
  {
    preset: "sky-strong",
    en: "Strong Sky",
    zh: "深天蓝",
    group: "strong",
    value: "#206a83",
  },
  {
    preset: "lime-strong",
    en: "Strong Lime",
    zh: "深草绿",
    group: "strong",
    value: "#5b7f24",
  },
  {
    preset: "pink-strong",
    en: "Strong Pink",
    zh: "深粉",
    group: "strong",
    value: "#943d73",
  },
  {
    preset: "gray-strong",
    en: "Strong Gray",
    zh: "深灰",
    group: "strong",
    value: "#626f86",
  },
];

export function findLabelColorPreset(
  presetOrHex?: string | null,
): LabelColorPreset | undefined {
  if (!presetOrHex) return undefined;
  const lower = presetOrHex.toLowerCase();
  return LABEL_COLOR_PALETTE.find(
    (c) => c.preset === lower || c.value.toLowerCase() === lower,
  );
}

export const REMINDER_OPTIONS = [
  { value: "", en: "No Reminder", zh: "无提醒", offsetMinutes: 0 },
  {
    value: "30_minutes_before",
    en: "30 Minutes Before",
    zh: "提前 30 分钟",
    offsetMinutes: 30,
  },
  {
    value: "1_hour_before",
    en: "1 Hour Before",
    zh: "提前 1 小时",
    offsetMinutes: 60,
  },
  {
    value: "2_hours_before",
    en: "2 Hours Before",
    zh: "提前 2 小时",
    offsetMinutes: 120,
  },
  {
    value: "1_day_before",
    en: "1 Day Before",
    zh: "提前 1 天",
    offsetMinutes: 24 * 60,
  },
  {
    value: "2_days_before",
    en: "2 Days Before",
    zh: "提前 2 天",
    offsetMinutes: 48 * 60,
  },
  {
    value: "1_week_before",
    en: "1 Week Before",
    zh: "提前 1 周",
    offsetMinutes: 7 * 24 * 60,
  },
] as const;

export function getReminderOptions(): { value: string; title: string }[] {
  return REMINDER_OPTIONS.map((r) => ({
    value: r.value,
    title: tr(r.en, r.zh),
  }));
}

export function getReminderLabel(type?: string | null): string {
  if (!type) return "";
  const found = REMINDER_OPTIONS.find((r) => r.value === type);
  return found ? tr(found.en, found.zh) : type;
}

export function computeReminderPayload(
  dueDate: Date | null,
  reminderType: string,
  customRemindAt: Date | null,
): { reminder_type: string; remind_at: string | null } {
  if (customRemindAt) {
    return {
      reminder_type: reminderType || "",
      remind_at: formatDateTime(customRemindAt),
    };
  }
  if (reminderType && dueDate) {
    const preset = REMINDER_OPTIONS.find((r) => r.value === reminderType);
    if (preset && preset.offsetMinutes > 0) {
      const remindDate = new Date(
        dueDate.getTime() - preset.offsetMinutes * 60_000,
      );
      return {
        reminder_type: reminderType,
        remind_at: formatDateTime(remindDate),
      };
    }
    return { reminder_type: reminderType, remind_at: null };
  }
  return { reminder_type: "", remind_at: null };
}

/**
 * Parse human duration like "90", "1.5h", "1h30m", "2h 15m", "45m" into minutes.
 * Returns null if empty; NaN if invalid.
 */
export function parseDurationToMinutes(raw: string): number | null {
  const s = raw.trim().toLowerCase();
  if (!s) return null;
  if (/^\d+$/.test(s)) return Number(s);

  const hm = s.match(
    /^(?:(\d+(?:\.\d+)?)\s*h(?:ours?)?)?\s*(?:(\d+(?:\.\d+)?)\s*m(?:in(?:utes?)?)?)?$/,
  );
  if (hm && (hm[1] !== undefined || hm[2] !== undefined)) {
    const h = hm[1] ? Number(hm[1]) : 0;
    const m = hm[2] ? Number(hm[2]) : 0;
    return Math.round(h * 60 + m);
  }
  return Number.NaN;
}

export function parseServerDate(str?: string | null): Date | null {
  if (!str) return null;
  const d = new Date(str.replace(" ", "T"));
  return Number.isNaN(d.getTime()) ? null : d;
}
