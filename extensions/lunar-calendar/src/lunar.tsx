import { Detail, ActionPanel, Action, environment, type LaunchProps } from "@raycast/api";
import { useState, useMemo, useEffect } from "react";
import { Solar } from "lunar-javascript";
import {
  type HolidayMap,
  getHolidayStatus,
  getLunarText,
  loadHolidaysForYear,
  updateYearHolidays,
} from "./lib/calendar";

interface CalendarCell {
  day: number;
  isCurrentMonth: boolean;
  solar: Solar;
  dateStr: string;
  lunarText: string;
  holidayStatus: { isHoliday?: boolean; isWork?: boolean };
  isToday: boolean;
  isWeekend: boolean;
}

export default function Command(props: LaunchProps) {
  const [currentDate, setCurrentDate] = useState(() => new Date());
  const [holidays, setHolidays] = useState<HolidayMap>({});

  // 从 Widget 跳转时带上 resetToToday：即使 Raycast 复用了已打开的视图，也回到当月并把今天高亮
  useEffect(() => {
    if (props.launchContext?.resetToToday) {
      setCurrentDate(new Date());
    }
  }, [props.launchContext]);

  const year = currentDate.getFullYear();
  const month = currentDate.getMonth() + 1;

  // 1. 动态加载节假日数据（带完整的英文缓存与网络请求日志）
  useEffect(() => {
    let isMounted = true;

    // 通用获取指定年份数据的异步函数（缓存、去重与网络逻辑统一在 lib/calendar 中）
    function fetchYearHolidays(targetYear: number, isPreload = false): Promise<HolidayMap> {
      return loadHolidaysForYear(targetYear, {
        preload: isPreload,
        onData: (map) => {
          if (isMounted) {
            setHolidays((prev) => updateYearHolidays(prev, targetYear, map));
          }
        },
      });
    }

    // A. 加载当前选中的年份数据，同时根据月份并发独立加载相邻年份（解决跨月显示与等待串行慢的问题）
    async function loadAllRequiredYears() {
      // 1 月视图头部会带上一年 12 月，12 月视图尾部会带下一年 1 月
      const targets: number[] = [year];
      if (month === 1) targets.push(year - 1);
      else if (month === 12) targets.push(year + 1);

      const results = await Promise.all(
        targets.map((targetYear) =>
          fetchYearHolidays(targetYear, targetYear !== year).then((map) => ({ targetYear, map }))
        )
      );

      // 以返回值为准再合并一次：请求去重锁可能让某个调用的 onData 回调不触发，
      // 只依赖回调会漏掉相邻年份数据（12 月尾部的元旦「休」角标因此不显示）
      if (!isMounted) return;
      setHolidays((prev) => {
        let next = prev;
        for (const { targetYear, map } of results) {
          next = updateYearHolidays(next, targetYear, map);
        }
        return next;
      });
    }

    loadAllRequiredYears();

    // B. 如果当前真实时间是 11 月或 12 月，在后台静默预热加载下一年
    const realNow = new Date();
    const realCurrentYear = realNow.getFullYear();
    const realCurrentMonth = realNow.getMonth() + 1;
    if (realCurrentMonth >= 11 && year === realCurrentYear) {
      fetchYearHolidays(realCurrentYear + 1, true);
    }

    return () => {
      isMounted = false;
    };
  }, [year, month]);

  // 2. 构建当月日历数据
  const calendarData = useMemo(() => {
    const today = new Date();
    const todayStr = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, "0")}-${String(today.getDate()).padStart(2, "0")}`;

    const firstDay = new Date(year, month - 1, 1);
    let firstDayOfWeek = firstDay.getDay() - 1;
    if (firstDayOfWeek === -1) firstDayOfWeek = 6;

    const totalDays = new Date(year, month, 0).getDate();
    const cells: CalendarCell[] = [];

    // 上月补齐
    const prevMonthTotalDays = new Date(year, month - 1, 0).getDate();
    for (let i = firstDayOfWeek - 1; i >= 0; i--) {
      const d = prevMonthTotalDays - i;
      const m = month === 1 ? 12 : month - 1;
      const y = month === 1 ? year - 1 : year;
      const dateStr = `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
      const solar = Solar.fromYmd(y, m, d);
      const dayOfWeek = new Date(y, m - 1, d).getDay();

      cells.push({
        day: d,
        isCurrentMonth: false,
        solar,
        dateStr,
        lunarText: getLunarText(solar),
        holidayStatus: getHolidayStatus(solar, holidays[dateStr]),
        isToday: dateStr === todayStr,
        isWeekend: dayOfWeek === 0 || dayOfWeek === 6,
      });
    }

    // 当月天数
    for (let d = 1; d <= totalDays; d++) {
      const dateStr = `${year}-${String(month).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
      const solar = Solar.fromYmd(year, month, d);
      const dayOfWeek = new Date(year, month - 1, d).getDay();

      cells.push({
        day: d,
        isCurrentMonth: true,
        solar,
        dateStr,
        lunarText: getLunarText(solar),
        holidayStatus: getHolidayStatus(solar, holidays[dateStr]),
        isToday: dateStr === todayStr,
        isWeekend: dayOfWeek === 0 || dayOfWeek === 6,
      });
    }

    // 下月补齐
    const remaining = 7 - (cells.length % 7);
    if (remaining < 7) {
      for (let d = 1; d <= remaining; d++) {
        const m = month === 12 ? 1 : month + 1;
        const y = month === 12 ? year + 1 : year;
        const dateStr = `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
        const solar = Solar.fromYmd(y, m, d);
        const dayOfWeek = new Date(y, m - 1, d).getDay();

        cells.push({
          day: d,
          isCurrentMonth: false,
          solar,
          dateStr,
          lunarText: getLunarText(solar),
          holidayStatus: getHolidayStatus(solar, holidays[dateStr]),
          isToday: dateStr === todayStr,
          isWeekend: dayOfWeek === 0 || dayOfWeek === 6,
        });
      }
    }

    return cells;
  }, [year, month, holidays]);

  // 每次渲染都读取当前外观（light / dark），使用 appearance 而非旧字段 theme
  const appearance = environment.appearance;

  const markdown = useMemo(() => {
    const isDark = appearance === "dark";
    const fullCalendarSvg = generateFullCalendarSvg(calendarData, isDark);

    // Markdown 标题格式改为中文：xxxx 年 x 月
    const titleText = `${year} 年 ${month} 月`;

    return `# ${titleText}\n\n![Calendar](${fullCalendarSvg})`;
  }, [year, month, calendarData, appearance]);

  // 使用准确的相对月份加减，规避构造函数越界偏差
  const nextMonth = () => setCurrentDate(new Date(currentDate.getFullYear(), currentDate.getMonth() + 1, 1));
  const prevMonth = () => setCurrentDate(new Date(currentDate.getFullYear(), currentDate.getMonth() - 1, 1));
  const resetToday = () => setCurrentDate(new Date());

  return (
    <Detail
      markdown={markdown}
      actions={
        <ActionPanel>
          <Action
            title="Next Month"
            shortcut={{
              macOS: { modifiers: ["cmd"], key: "arrowRight" },
              Windows: { modifiers: ["ctrl"], key: "arrowRight" },
            }}
            onAction={nextMonth}
          />
          <Action
            title="Previous Month"
            shortcut={{
              macOS: { modifiers: ["cmd"], key: "arrowLeft" },
              Windows: { modifiers: ["ctrl"], key: "arrowLeft" },
            }}
            onAction={prevMonth}
          />
          <Action
            title="Reset to Today"
            shortcut={{
              macOS: { modifiers: ["cmd"], key: "t" },
              Windows: { modifiers: ["ctrl"], key: "t" },
            }}
            onAction={resetToday}
          />
        </ActionPanel>
      }
    />
  );
}

// 渲染整张完整月历 SVG（自动根据 isDark 切换配色）
function generateFullCalendarSvg(calendarData: CalendarCell[], isDark: boolean) {
  const fontFamily = "system-ui, sans-serif";
  const colWidth = 100;
  const rowHeight = 85;
  const headerHeight = 40;

  const totalWidth = colWidth * 7;
  const rowCount = Math.ceil(calendarData.length / 7);
  const totalHeight = headerHeight + rowCount * rowHeight;

  // 主题配色字典（定义 Light 与 Dark 差异，角标与高亮红/蓝保持统一）
  const theme = {
    weekdayHeader: isDark ? "#A0AEC0" : "#718096",
    weekendHeader: isDark ? "#FF4D4F" : "#EB3434",

    // 公历数字文本
    currentMonthText: isDark ? "#FFFFFF" : "#1a202c",
    otherMonthText: isDark ? "#4A5568" : "rgba(0, 0, 0, 0.35)",
    weekendText: isDark ? "#FF4D4F" : "#EB3434",

    // 农历文本
    currentMonthLunar: isDark ? "#A0AEC0" : "#718096",
    otherMonthLunar: isDark ? "#4A5568" : "rgba(0, 0, 0, 0.25)",
    weekendLunar: isDark ? "#FF4D4F" : "#EB3434",

    // 调休（班）日文本
    workText: isDark ? "#CBD5E0" : "#4E5877",
    workLunar: isDark ? "#A0AEC0" : "#4E5877",

    // 休假背景
    holidayBg: isDark ? "#FA52521F" : "#FA52520A",
  };

  // 表头
  const headers = [
    { text: "一", color: theme.weekdayHeader },
    { text: "二", color: theme.weekdayHeader },
    { text: "三", color: theme.weekdayHeader },
    { text: "四", color: theme.weekdayHeader },
    { text: "五", color: theme.weekdayHeader },
    { text: "六", color: theme.weekendHeader },
    { text: "日", color: theme.weekendHeader },
  ];

  const headerSvg = headers
    .map((h, i) => {
      const centerX = i * colWidth + colWidth / 2;
      return `<text x="${centerX}" y="24" font-size="16" font-weight="600" fill="${h.color}" text-anchor="middle" font-family="${fontFamily}">${h.text}</text>`;
    })
    .join("");

  const cardW = 60;
  const cardH = 60;

  const badgeW = 18;
  const badgeH = 18;

  // 渲染日期网格
  const cellsSvg = calendarData
    .map((item, idx) => {
      const col = idx % 7;
      const row = Math.floor(idx / 7);

      const startX = col * colWidth;
      const startY = headerHeight + row * rowHeight;

      const centerX = startX + colWidth / 2;
      const centerY = startY + rowHeight / 2;

      const rectX = centerX - cardW / 2;
      const rectY = centerY - cardH / 2;

      let rectSvg = "";
      let textColor = item.isCurrentMonth ? theme.currentMonthText : theme.otherMonthText;
      let lunarColor = item.isCurrentMonth ? theme.currentMonthLunar : theme.otherMonthLunar;

      // 收集并构建角标对象，以便统一按优先级在右上角从上到下排列
      const rawBadges: { type: string; svg: string; priority: number }[] = [];

      // 当月周末
      if (item.isCurrentMonth && item.isWeekend) {
        textColor = theme.weekendText;
        lunarColor = theme.weekendLunar;
      }

      // 1. 调休（班）：优先级设高一点，使其排在上方
      if (item.holidayStatus.isWork) {
        textColor = theme.workText;
        lunarColor = theme.workLunar;
        const bX = rectX + cardW - badgeW / 2;
        rawBadges.push({
          type: "work",
          priority: 1, // 优先级更高，排在上方
          svg: `
            <rect x="${bX}" y="0" width="${badgeW}" height="${badgeH}" rx="4" fill="#4E5877"/>
            <text x="${bX + badgeW / 2}" y="13" font-size="11" font-weight="bold" fill="#ffffff" text-anchor="middle" font-family="${fontFamily}">班</text>
          `,
        });
      }
      // 2. 放假（休）：优先级设高一点，使其排在上方
      else if (item.holidayStatus.isHoliday) {
        rectSvg = `<rect x="${rectX}" y="${rectY}" width="${cardW}" height="${cardH}" rx="10" fill="${theme.holidayBg}"/>`;
        textColor = isDark ? "#FF4D4F" : "#EB3434";
        lunarColor = isDark ? "#FF4D4F" : "#EB3434";
        const bX = rectX + cardW - badgeW / 2;
        rawBadges.push({
          type: "holiday",
          priority: 1, // 优先级更高，排在上方
          svg: `
            <rect x="${bX}" y="0" width="${badgeW}" height="${badgeH}" rx="4" fill="#EB3434"/>
            <text x="${bX + badgeW / 2}" y="13" font-size="11" font-weight="bold" fill="#ffffff" text-anchor="middle" font-family="${fontFamily}">休</text>
          `,
        });
      }

      // 3. 今天（今）：蓝色高亮框，优先级设低一点，使其排在下方
      if (item.isToday) {
        rectSvg = `<rect x="${rectX}" y="${rectY}" width="${cardW}" height="${cardH}" rx="10" fill="none" stroke="#4E6EF2" stroke-width="2"/>`;
        textColor = "#4E6EF2";
        lunarColor = "#4E6EF2";

        const bX = rectX + cardW - badgeW / 2;
        rawBadges.push({
          type: "today",
          priority: 2, // 优先级较低，“今”排在下方
          svg: `
            <rect x="${bX}" y="0" width="${badgeW}" height="${badgeH}" rx="4" fill="#4E6EF2"/>
            <text x="${bX + badgeW / 2}" y="13" font-size="11" font-weight="bold" fill="#ffffff" text-anchor="middle" font-family="${fontFamily}">今</text>
          `,
        });
      }

      // 按照优先级排序，数字小的排在最上方
      rawBadges.sort((a, b) => a.priority - b.priority);

      const badgeSvg = rawBadges
        .map((b, bIdx) => {
          // 每个角标垂直向下错开 20px (badgeH 18 + 间距 2)
          const offsetY = rectY - badgeH / 2 + bIdx * 20;
          return `<g transform="translate(0, ${offsetY})">${b.svg}</g>`;
        })
        .join("");

      // 节日名可能远长于农历日期（如「全国中小学生安全教育日」）或多个节日并列，
      // 过长时缩小字号并压缩字距，保证文本完整显示且不溢出到相邻格子
      const lunarTextLength = Array.from(item.lunarText).length;
      const lunarFontSize = lunarTextLength > 8 ? 9 : lunarTextLength > 6 ? 10 : 12;
      const lunarTextLengthAttr = lunarTextLength > 6 ? ` textLength="88" lengthAdjust="spacingAndGlyphs"` : "";

      return `
        <g>
          ${rectSvg}
          ${badgeSvg}
          <text x="${centerX}" y="${centerY - 5}" font-size="24" font-weight="600" fill="${textColor}" text-anchor="middle" dominant-baseline="middle" font-family="${fontFamily}">${item.day}</text>
          <text x="${centerX}" y="${centerY + 16}" font-size="${lunarFontSize}" font-weight="500" fill="${lunarColor}" text-anchor="middle" font-family="${fontFamily}"${lunarTextLengthAttr}>${item.lunarText}</text>
        </g>
      `;
    })
    .join("");

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${totalWidth} ${totalHeight}" data-theme="${isDark ? "dark" : "light"}">
    ${headerSvg}
    ${cellsSvg}
  </svg>`;

  return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
}
