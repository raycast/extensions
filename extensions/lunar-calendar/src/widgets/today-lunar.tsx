import { Action, ActionPanel, Color, Icon, LaunchType, Widget, launchCommand } from "@raycast/api";
import { useCachedPromise } from "@raycast/utils";
import { useEffect, useMemo, useState } from "react";
import { type HolidayMap, dateKey, getTodayInfo, loadHolidaysForYear } from "../lib/calendar";

/**
 * 「今日农历」Widget：展示公历日期、星期、工作日/休假状态、农历日期与干支年、今日节日 / 节气。
 * 数据与原「Chinese Lunar Calendar」月历命令共用 lib/calendar 中的缓存与计算逻辑。
 */

/**
 * Widget run 超过 30 秒会被 Raycast 判为刷新失败。
 * loader 自带 deadline（略大于共享层的 10 秒请求超时），异常挂起时也能用本地日历数据完成卡片。
 */
const LOAD_DEADLINE_MS = 15_000;

/** useCachedPromise 的 loader：deadline 放在这里，保证 hook 的 isLoading 会在 30 秒内变 false */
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

// Widget 的主动作：打开月历命令并定位到今天。
// Raycast 规定 launchCommand(LaunchType.UserInitiated) 只能在 action 中调用；
// context 让月历命令在复用已有视图时也能显式回到当月。
function openToday() {
  return launchCommand({ name: "lunar", type: LaunchType.UserInitiated, context: { resetToToday: true } });
}

// 点击卡片上的任一 item 都运行它的第一个 action，所以「打开今天」必须是每个 item 的主动作；
// 复制类动作保留为次要动作，仍可通过 ⌘K 动作面板使用。
function itemActions(copyTitle: string, copyContent: string) {
  return (
    <ActionPanel>
      <Action title="Show Today" icon={Icon.Calendar} onAction={openToday} />
      <Action.CopyToClipboard title={copyTitle} content={copyContent} />
    </ActionPanel>
  );
}

export default function TodayLunar() {
  const [now, setNow] = useState(() => new Date());
  const year = now.getFullYear();

  // 异步数据统一交给 @raycast/utils 的 data hook：先返回缓存再校验，isLoading 直接传给 Widget.List
  const { data, isLoading } = useCachedPromise(loadWidgetHolidays, [year], {
    keepPreviousData: true,
    // hook 默认的 onError 会弹 toast，而 widget 中只有 action 能弹反馈，这里只记录日志
    onError: (error) => console.error("[Lunar Widget] Failed to load holidays:", error),
  });
  const holidays = data ?? {};

  // Widget 可见期间会持续运行，每分钟检查一次是否跨日，跨日则刷新卡片
  useEffect(() => {
    const timer = setInterval(() => {
      setNow((prev) => (dateKey(prev) === dateKey(new Date()) ? prev : new Date()));
    }, 60_000);
    return () => clearInterval(timer);
  }, []);

  const info = useMemo(() => getTodayInfo(now, holidays), [now, holidays]);
  const statusColor = info.isWork ? Color.Blue : info.statusLabel === "工作日" ? Color.Green : Color.Red;

  return (
    <Widget.List
      isLoading={isLoading}
      layout={Widget.List.Layout.Rows}
      actions={
        <ActionPanel>
          <Action title="Show Today" icon={Icon.Calendar} onAction={openToday} />
          <Action.CopyToClipboard title="复制今日信息" content={info.fullText} />
          <Action.CopyToClipboard
            title="复制农历日期"
            content={`${info.lunarYear} ${info.lunarMonth}${info.lunarDay}`}
          />
        </ActionPanel>
      }
    >
      <Widget.EmptyState title="暂无日历数据" subtitle="打开农历月历以加载节假日数据" />

      <Widget.List.Item
        id="solar-date"
        title={info.solarDate}
        subtitle={info.weekdaySubtitle}
        icon={{ source: Icon.Calendar, tintColor: Color.Blue }}
        accessories={[{ text: { value: info.statusLabel, color: statusColor }, tooltip: "今日放假 / 上班状态" }]}
        actions={itemActions("复制公历日期", `${info.solarDate} ${info.weekday}`)}
      />

      <Widget.List.Item
        id="lunar-date"
        title={info.lunarDay}
        subtitle={info.lunarMonth}
        icon={{ source: Icon.Moon, tintColor: Color.Red }}
        accessories={[{ text: info.lunarYear }]}
        actions={itemActions("复制农历日期", `${info.lunarYear} ${info.lunarMonth}${info.lunarDay}`)}
      />

      <Widget.List.Item
        id="festival"
        title="今日节日 / 节气"
        icon={{ source: Icon.Leaf, tintColor: Color.Green }}
        accessories={[
          {
            text: info.festival,
            // 节日较多时 accessory 会被卡片宽度截断，悬停仍可查看完整名称
            tooltip: info.festival === "无" ? "今日无节日 / 节气" : `今日节日 / 节气：${info.festival}`,
          },
        ]}
        actions={itemActions("复制节日 / 节气", info.festival)}
      />
    </Widget.List>
  );
}
