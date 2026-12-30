export interface DayMetrics {
  localDate: string;
  activeSeconds: number;
  deepWorkSeconds: number;
  contextSwitchCount: number;
  focusScore?: number | null;
}

export interface DayPoint {
  label: string;
  dateStr: string;
  activeSeconds: number;
  deepWorkSeconds: number;
  switches: number;
  focusScore?: number | null;
  hasData: boolean;
}

export function localDateString(d: Date): string {
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

export function sevenDayWindow(now = new Date()): { startDate: string; endDate: string } {
  const end = new Date(now);
  const start = new Date(now);
  start.setDate(start.getDate() - 6);
  return { startDate: localDateString(start), endDate: localDateString(end) };
}

export function datesInSevenDayWindow(now = new Date()): string[] {
  const { startDate, endDate } = sevenDayWindow(now);
  const dates: string[] = [];
  const cursor = parseLocalDate(startDate);
  const last = parseLocalDate(endDate);
  while (cursor.getTime() <= last.getTime()) {
    dates.push(localDateString(cursor));
    cursor.setDate(cursor.getDate() + 1);
  }
  return dates;
}

export function inclusiveDayCount(startDate: string, endDate: string): number {
  const start = parseLocalDate(startDate);
  const end = parseLocalDate(endDate);
  return Math.round((end.getTime() - start.getTime()) / 86_400_000) + 1;
}

export function getPast7Days(rangeDays: DayMetrics[], todaySummary: DayMetrics, now = new Date()): DayPoint[] {
  const mapByDate = new Map<string, DayMetrics>();
  for (const day of rangeDays) {
    if (day.localDate) mapByDate.set(day.localDate, day);
  }
  if (todaySummary.localDate) {
    mapByDate.set(todaySummary.localDate, todaySummary);
  }

  const dates = datesInSevenDayWindow(now);
  return dates.map((dateStr, index) => {
    const dayData = mapByDate.get(dateStr);
    const isToday = index === dates.length - 1;
    const label = isToday ? "Today" : weekdayLabel(parseLocalDate(dateStr));
    const hasData = dayData !== undefined && (dayData.activeSeconds > 0 || dayData.contextSwitchCount > 0);
    return {
      label,
      dateStr,
      activeSeconds: dayData?.activeSeconds ?? 0,
      deepWorkSeconds: dayData?.deepWorkSeconds ?? 0,
      switches: dayData?.contextSwitchCount ?? 0,
      focusScore: dayData?.focusScore,
      hasData,
    };
  });
}

export function averageSwitchesExcludingToday(days: DayPoint[]): { avgSwitches: number; baselineCount: number } {
  if (days.length === 0) return { avgSwitches: 0, baselineCount: 0 };
  const today = days[days.length - 1]?.dateStr;
  const baseline = days.filter((day) => day.dateStr !== today && day.hasData);
  if (baseline.length === 0) return { avgSwitches: 0, baselineCount: 0 };
  const total = baseline.reduce((sum, day) => sum + day.switches, 0);
  return { avgSwitches: Math.round(total / baseline.length), baselineCount: baseline.length };
}

function parseLocalDate(value: string): Date {
  const [year, month, day] = value.split("-").map(Number);
  return new Date(year, month - 1, day);
}

function weekdayLabel(date: Date): string {
  return date.toLocaleDateString("en-US", { weekday: "short" });
}

export function formatDuration(totalSeconds: number): string {
  if (!Number.isFinite(totalSeconds) || totalSeconds <= 0) {
    return "0m";
  }
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.round((totalSeconds % 3600) / 60);

  if (hours > 0) {
    return `${hours}h ${minutes}m`;
  }
  return `${minutes}m`;
}

export function generateVerdict(
  switchesToday: number,
  avgSwitches: number,
  deepWorkSeconds: number,
  bestDeepWorkSeconds: number,
  hasHistory: boolean,
): string {
  if (!hasHistory && deepWorkSeconds === 0 && switchesToday === 0) {
    return "Ready when you are. Start a workspace or begin some deep work.";
  }

  if (deepWorkSeconds >= 1800 && deepWorkSeconds >= bestDeepWorkSeconds && hasHistory) {
    return `${formatDuration(deepWorkSeconds)} of deep work today. Your best day in the last 7 days.`;
  }

  if (hasHistory && avgSwitches > 0) {
    if (switchesToday <= Math.round(avgSwitches * 0.75)) {
      return `${switchesToday} switches today, against your average of ${avgSwitches}. A focused day.`;
    } else if (switchesToday >= Math.round(avgSwitches * 1.3)) {
      return `${switchesToday} switches today, against your average of ${avgSwitches}. More context switching than usual.`;
    } else {
      return `${switchesToday} switches today, against your average of ${avgSwitches}. A steady day.`;
    }
  }

  if (deepWorkSeconds > 0) {
    return `${formatDuration(deepWorkSeconds)} of deep work logged today.`;
  }

  return `${switchesToday} context switches logged today.`;
}
