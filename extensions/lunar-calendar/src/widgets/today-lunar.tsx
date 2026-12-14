import { Action, ActionPanel, Color, Icon, LaunchType, Widget, launchCommand } from "@raycast/api";
import { useEffect, useMemo, useState } from "react";
import { type HolidayMap, dateKey, getTodayInfo, loadHolidaysForYear } from "../lib/calendar";

/**
 * 「今日农历」Widget：展示公历日期、星期、工作日/休假状态、农历日期与干支年、今日节日 / 节气。
 * 数据与原「Chinese Lunar Calendar」月历命令共用 lib/calendar 中的缓存与计算逻辑。
 */

/**
 * Widget run 超过 30 秒会被 Raycast 判为刷新失败。
 * 略大于共享层的 10 秒请求超时，让正常路径带回网络数据，只在加载意外挂起时兜底。
 */
const LOAD_DEADLINE_MS = 15_000;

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
  const [holidays, setHolidays] = useState<HolidayMap>({});
  const [isLoading, setIsLoading] = useState(true);

  const year = now.getFullYear();

  // 节假日数据（先读缓存秒开，必要时再请求 holiday-cn）
  useEffect(() => {
    let isMounted = true;
    let finished = false;

    // 无论数据正常返回、报错还是超时，都必须让 isLoading 变 false 以完成本次 run
    const finish = (map?: HolidayMap) => {
      if (!isMounted || finished) return;
      finished = true;
      clearTimeout(deadline);
      if (map) setHolidays(map);
      setIsLoading(false);
    };

    // 独立兜底：即使共享层的加载意外挂起，也用已有的缓存 / 本地日历数据完成卡片
    const deadline = setTimeout(() => {
      console.log("[Lunar Widget] Load deadline reached, completing with cached or local calendar data");
      finish();
    }, LOAD_DEADLINE_MS);

    loadHolidaysForYear(year, {
      logTag: "Widget",
      onData: (map) => {
        if (isMounted && !finished) setHolidays(map);
      },
    })
      .then(finish)
      .catch(() => finish());

    return () => {
      isMounted = false;
      clearTimeout(deadline);
    };
  }, [year]);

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
        accessories={[{ text: info.festival, tooltip: "节气、传统节日与法定节假日" }]}
        actions={itemActions("复制节日 / 节气", info.festival)}
      />
    </Widget.List>
  );
}
