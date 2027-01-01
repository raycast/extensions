import { Action, ActionPanel, Icon, LaunchType, Widget, launchCommand } from "@raycast/api";
import { useCachedPromise } from "@raycast/utils";
import { useEffect, useMemo, useState } from "react";
import { type HolidayMap, type TodayInfo, dateKey, getTodayInfo, loadHolidaysForYear } from "../lib/calendar";

/**
 * 「今日农历」Widget — 方案 A（双行主次）
 *
 * 视觉依据 widget设计稿/widget-design-A.html：放大的农历主值是卡片唯一焦点，
 * 下方一行收敛公历 / 星期 / 节气节日 / 休班等辅信息。
 *
 * Raycast Widget API 只提供固定模板，没有自定义字号、圆角、图标槽位的能力。
 * Widget.Stats 的 value 是模板里字号最大的文字，正好对应设计稿 27/600 的主值；
 * title 在 value 下方，对应设计稿的辅信息行。状态用文字区分——
 * 这是官方模板内对设计信息架构最接近的落地。
 */

/** Widget run 超过 30 秒会被 Raycast 判为刷新失败。loader 自带 deadline，异常挂起时也能完成卡片。 */
const LOAD_DEADLINE_MS = 15_000;

async function loadWidgetHolidays(year: number): Promise<HolidayMap> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const deadline = new Promise<HolidayMap>((resolve) => {
    timer = setTimeout(() => {
      console.log("[Lunar Widget] Load deadline reached, completing with cached or local calendar data");
      resolve({});
    }, LOAD_DEADLINE_MS);
  });

  try {
    return await Promise.race([loadHolidaysForYear(year, { logTag: "Widget" }), deadline]);
  } finally {
    clearTimeout(timer);
  }
}

function openToday() {
  return launchCommand({ name: "lunar", type: LaunchType.UserInitiated, context: { resetToToday: true } });
}

function itemActions(info: TodayInfo) {
  return (
    <ActionPanel>
      <Action title="Show Today" icon={Icon.Calendar} onAction={openToday} />
      <Action.CopyToClipboard title="复制今日信息" content={info.fullText} />
      <Action.CopyToClipboard title="复制公历日期" content={`${info.solarDate} ${info.weekday}`} />
      <Action.CopyToClipboard title="复制农历日期" content={`${info.lunarYear} ${info.lunarMonth}${info.lunarDay}`} />
      <Action.CopyToClipboard title="复制节日 / 节气" content={info.festival} />
    </ActionPanel>
  );
}

/** 副信息行：按设计稿的状态定义切换内容，塞进 Stats.Item 的 title */
function subline(info: TodayInfo, dateShort: string, weekdayShort: string): string {
  // 调休上班必须最先判断：getTodayInfo 会把法定节日名也塞进 festival（放假/补班都有），
  // 若先看 festival 就会吞掉「调休上班」警告，让用户误以为不用上班。节日名作为附加信息保留。
  if (info.isWork) {
    const festival = info.festival !== "无" ? ` · ${info.festival}` : "";
    return `农历 · 调休上班${festival} · ${dateShort} · ${weekdayShort}`;
  }
  // 节气 / 节日优先于「休假」（设计稿的节日示例正是春节，本身也是法定假日）
  if (info.festival && info.festival !== "无") {
    return `农历 · ${info.festival} · ${dateShort}`;
  }
  if (info.isHoliday) {
    return `农历 · 休假 · ${dateShort} · ${weekdayShort}`;
  }
  return `农历 · ${dateShort} · ${info.weekday}`;
}

export default function TodayLunar() {
  const [now, setNow] = useState(() => new Date());
  const year = now.getFullYear();

  const { data, isLoading } = useCachedPromise(loadWidgetHolidays, [year], {
    keepPreviousData: true,
    onError: (error) => console.error("[Lunar Widget] Failed to load holidays:", error),
  });
  const holidays = data ?? {};

  // Widget 可见期间持续运行，每分钟检查跨日，跨日则刷新卡片
  useEffect(() => {
    const timer = setInterval(() => {
      setNow((prev) => (dateKey(prev) === dateKey(new Date()) ? prev : new Date()));
    }, 60_000);
    return () => clearInterval(timer);
  }, []);

  const info = useMemo(() => getTodayInfo(now, holidays), [now, holidays]);

  const dateShort = `${now.getMonth() + 1}月${now.getDate()}日`;
  const weekdayShort = info.weekday.replace("星期", "周");
  const lunarValue = `${info.lunarMonth}${info.lunarDay}`;

  return (
    <Widget.Stats isLoading={isLoading} actions={itemActions(info)}>
      <Widget.EmptyState title="暂无日历数据" subtitle="打开农历月历以加载节假日数据" />
      <Widget.Stats.Item
        id="today-lunar"
        value={lunarValue}
        title={subline(info, dateShort, weekdayShort)}
        actions={itemActions(info)}
      />
    </Widget.Stats>
  );
}
