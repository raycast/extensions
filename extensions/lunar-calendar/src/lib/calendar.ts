import { LocalStorage } from "@raycast/api";
import { Solar, HolidayUtil } from "lunar-javascript";

/** 归一化后的节假日条目（来自 holiday-cn 接口或本地缓存） */
export interface HolidayItem {
  holiday: boolean; // true 为放假，false 为调休上班
  name: string; // 节假日名称
  wage?: number;
  date?: string;
  rest?: number;
}

/** Key 格式: YYYY-MM-DD */
export interface HolidayMap {
  [dateStr: string]: HolidayItem;
}

/** holiday-cn 接口返回的节假日类型定义 */
interface HolidayCNItem {
  name: string;
  date: string; // 格式: YYYY-MM-DD
  isOffDay: boolean; // true 为放假，false 为调休上班
}

/** 缓存结构定义（带写入时间戳） */
interface CachedHolidayWrapper {
  timestamp: number;
  holidays: HolidayMap;
}

/** Widget 卡片上展示的今日信息 */
export interface TodayInfo {
  solarDate: string; // 12 月 14 日
  weekday: string; // 星期一
  weekdaySubtitle: string; // 星期一 · 公历
  lunarDay: string; // 初六
  lunarMonth: string; // 冬月
  lunarYear: string; // 农历 · 丙午年
  statusLabel: string; // 工作日 / 休假 / 调休上班
  isHoliday: boolean;
  isWork: boolean;
  festival: string; // 今日节日 / 节气，无则为 "无"
  fullText: string; // 用于复制的完整信息
}

export interface LoadHolidaysOptions {
  preload?: boolean;
  logTag?: string;
  /** 缓存命中或网络数据回来时回调，调用方自行判断是否仍在挂载 */
  onData?: (holidays: HolidayMap) => void;
}

const ONE_DAY_MS = 24 * 60 * 60 * 1000;

/** holiday-cn 请求的最长等待时间：Raycast 规定 widget run 超过 30 秒即失败，这里留足余量 */
const FETCH_TIMEOUT_MS = 10_000;

// 全局请求去重锁，避免同一年份在并发时重复下载
const inFlightRequests: { [year: number]: Promise<HolidayMap> } = {};

/**
 * 主题纪念日 / 国际日：lunar-javascript 收录的不放假的宣传倡导类日子，
 * 既非传统节日、也非民俗节日，月历面板与 Widget 都不展示。
 * 这是一份排除名单，不是允许显示的白名单：西方节日（情人节、圣诞节等）、
 * 农历传统节日（含龙头节）、节气、主要公历节日与法定假日都不在其中，库将来新增的节日仍会自动显示。
 */
const HIDDEN_OBSERVANCE_DAYS = new Set([
  "消费者权益日",
  "全国中小学生安全教育日",
  "全国助残日",
  "全民国防教育日",
  "世界住房日",
]);

function isFestivalVisible(name: string): boolean {
  return !HIDDEN_OBSERVANCE_DAYS.has(name);
}

export function dateKey(date: Date): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

/** 按年份清理并替换节假日数据，防止官方修改/删除假期时残留旧徽标 */
export function updateYearHolidays(prev: HolidayMap, targetYear: number, newMap: HolidayMap): HolidayMap {
  const next = { ...prev };
  const prefix = `${targetYear}-`;
  for (const key of Object.keys(next)) {
    if (key.startsWith(prefix)) {
      delete next[key];
    }
  }
  return { ...next, ...newMap };
}

/**
 * 加载指定年份的节假日数据：LocalStorage 缓存优先，必要时从 holiday-cn 拉取。
 * 月历命令与 Widget 共用同一份缓存与去重逻辑，保证两处显示一致。
 */
export async function loadHolidaysForYear(targetYear: number, options: LoadHolidaysOptions = {}): Promise<HolidayMap> {
  if (targetYear in inFlightRequests) {
    const pending = inFlightRequests[targetYear];
    // 命中并发去重锁时也要通知本次调用方，否则它的 UI 永远拿不到已加载的数据
    if (options.onData) {
      pending.then(options.onData).catch(() => {});
    }
    return pending;
  }

  const { preload = false, logTag, onData } = options;
  const prefix = `[Lunar ${logTag ?? (preload ? "Preload" : "Load")} ${targetYear}]`;

  inFlightRequests[targetYear] = (async () => {
    const cacheKey = `holidays_${targetYear}`;
    const attemptKey = `last_attempt_${targetYear}`;

    console.log(`${prefix} ----------------------------------------`);
    console.log(`${prefix} Starting to load target year: ${targetYear}`);

    const [cachedString, lastAttemptString] = await Promise.all([
      LocalStorage.getItem<string>(cacheKey),
      LocalStorage.getItem<string>(attemptKey),
    ]);

    let cachedWrapper: CachedHolidayWrapper | null = null;
    if (cachedString) {
      try {
        cachedWrapper = JSON.parse(cachedString) as CachedHolidayWrapper;
        console.log(`${prefix} Cache hit, items count: ${Object.keys(cachedWrapper.holidays || {}).length}`);
      } catch (e) {
        console.error(`${prefix} Failed to parse local cache`, e);
      }
    } else {
      console.log(`${prefix} Cache miss (no local cache found)`);
    }

    // 有缓存先用缓存渲染，保证秒开
    if (cachedWrapper?.holidays) {
      console.log(`${prefix} Rendering UI using local cache`);
      onData?.(cachedWrapper.holidays);
    }

    const realNow = new Date();
    const realCurrentYear = realNow.getFullYear();
    const realCurrentMonth = realNow.getMonth() + 1;

    const hasEmptyCache = !cachedWrapper?.holidays || Object.keys(cachedWrapper.holidays).length === 0;
    const isFutureOrPreloadYear =
      targetYear > realCurrentYear || (targetYear === realCurrentYear && realCurrentMonth >= 11);

    const now = Date.now();
    const lastAttemptTime = lastAttemptString ? parseInt(lastAttemptString, 10) : 0;
    const attemptAge = now - lastAttemptTime;

    // 未来年份或年底预热期，即使有旧缓存也允许每 24 小时探测一次官方调整
    const needsFetch = hasEmptyCache || (isFutureOrPreloadYear && attemptAge > ONE_DAY_MS);

    console.log(`${prefix} Status Check -> Real Year: ${realCurrentYear}, Real Month: ${realCurrentMonth}`);
    console.log(`${prefix} Status Check -> Has Empty Cache (hasEmptyCache): ${hasEmptyCache}`);
    console.log(
      `${prefix} Status Check -> Is Future Or Preload Year (isFutureOrPreloadYear): ${isFutureOrPreloadYear}`
    );
    console.log(`${prefix} Status Check -> Last attempt age (hours): ${(attemptAge / (1000 * 60 * 60)).toFixed(2)}`);
    console.log(`${prefix} Status Check -> Needs Fetch (needsFetch): ${needsFetch}`);

    if (!needsFetch) {
      console.log(`${prefix} Conclusion: Valid cache exists or within 24h retry limit, skipping network request.`);
      return cachedWrapper?.holidays ?? {};
    }

    const url = `https://cdn.jsdelivr.net/gh/NateScarlet/holiday-cn@master/${targetYear}.json`;
    console.log(`${prefix} Conclusion: Fetching from API -> ${url}`);

    // 记录本次尝试时间（无论成功与否，24 小时内不再频繁重试）
    await LocalStorage.setItem(attemptKey, now.toString());

    // 给请求设置 deadline：网络挂起时及时放弃，让调用方用缓存或本地日历数据完成渲染
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);
    try {
      const response = await fetch(url, { signal: controller.signal });
      if (!response.ok) {
        console.log(`${prefix} Holiday data not published yet (HTTP ${response.status}), skip this time.`);
        return cachedWrapper?.holidays ?? {};
      }
      const json = (await response.json()) as { year?: number; days?: HolidayCNItem[] };

      console.log(`${prefix} API Response year: ${json.year}, days count: ${json.days?.length ?? 0}`);

      if (Array.isArray(json.days) && json.days.length > 0) {
        const normalized: HolidayMap = {};
        for (const item of json.days) {
          if (!item.date) continue;
          normalized[item.date] = {
            holiday: item.isOffDay,
            name: item.name,
            date: item.date,
          };
        }

        console.log(`${prefix} API request success, valid holiday items count: ${Object.keys(normalized).length}`);
        const newWrapper: CachedHolidayWrapper = { timestamp: Date.now(), holidays: normalized };
        await LocalStorage.setItem(cacheKey, JSON.stringify(newWrapper));
        console.log(`${prefix} New data successfully written to LocalStorage cache`);

        onData?.(normalized);
        return normalized;
      } else {
        console.log(`${prefix} Official holiday data not yet published or empty.`);
      }
    } catch (error) {
      console.error(`${prefix} Network error or deadline exceeded while fetching holiday data:`, error);
    } finally {
      clearTimeout(timeout);
    }
    return cachedWrapper?.holidays ?? {};
  })();

  try {
    return await inFlightRequests[targetYear];
  } finally {
    delete inFlightRequests[targetYear];
  }
}

/** 判断是否有休假/补班状态：优先使用 holiday-cn 数据，回退到农历库内置节假日 */
export function getHolidayStatus(solar: Solar, holidayItem?: HolidayItem): { isHoliday?: boolean; isWork?: boolean } {
  if (holidayItem) {
    return {
      isHoliday: holidayItem.holiday,
      isWork: !holidayItem.holiday,
    };
  }

  const h = HolidayUtil.getHoliday(solar.getYear(), solar.getMonth(), solar.getDay());
  if (h) {
    return {
      isHoliday: !h.isWork(),
      isWork: h.isWork(),
    };
  }

  return { isHoliday: false, isWork: false };
}

/**
 * 把节日名加入结果，不做任何白名单筛选。
 * 「元旦」与「元旦节」这类同一节日的不同写法视为重复，保留更完整的名称，
 * 避免官方放假名称与农历库名称在 Widget 上重复出现。
 */
function pushFestivalName(result: string[], name?: string): void {
  if (!name) return;
  const value = name.trim();
  if (!value) return;

  const sameIndex = result.findIndex(
    (existing) => existing === value || existing === `${value}节` || value === `${existing}节`
  );
  if (sameIndex >= 0) {
    if (value.length > result[sameIndex].length) result[sameIndex] = value;
    return;
  }
  result.push(value);
}

/**
 * 月历格子里的文本：优先展示当天节日 / 节气，否则显示农历日期。
 * 主题纪念日 / 国际日不展示，同日多个节日用「·」连接。
 */
export function getLunarText(solar: Solar): string {
  const lunar = solar.getLunar();
  const festivals: string[] = [];

  for (const f of solar.getFestivals()) {
    if (isFestivalVisible(f)) pushFestivalName(festivals, f);
  }
  pushFestivalName(festivals, lunar.getJieQi());
  for (const f of lunar.getFestivals()) {
    if (isFestivalVisible(f)) pushFestivalName(festivals, f);
  }

  if (festivals.length > 0) return festivals.join("·");

  const lunarDay = lunar.getDayInChinese();
  if (lunarDay === "初一") {
    return `${lunar.getMonthInChinese()}月`;
  }

  return lunarDay || "";
}

/** 汇总今日的节气、传统节日、公历节日与法定节假日名称（不展示主题纪念日 / 国际日） */
function getFestivals(solar: Solar, holidayName?: string): string[] {
  const result: string[] = [];
  const lunar = solar.getLunar();

  pushFestivalName(result, lunar.getJieQi());
  for (const f of lunar.getFestivals()) {
    if (isFestivalVisible(f)) pushFestivalName(result, f);
  }
  for (const f of solar.getFestivals()) {
    if (isFestivalVisible(f)) pushFestivalName(result, f);
  }
  pushFestivalName(result, holidayName);

  return result;
}

/** 组装 Widget 所需的今日农历信息 */
export function getTodayInfo(date: Date, holidays: HolidayMap): TodayInfo {
  const y = date.getFullYear();
  const m = date.getMonth() + 1;
  const d = date.getDate();

  const solar = Solar.fromYmd(y, m, d);
  const lunar = solar.getLunar();

  const solarDate = `${m} 月 ${d} 日`;
  const weekday = `星期${"日一二三四五六"[date.getDay()]}`;
  const weekdaySubtitle = `${weekday} · 公历`;

  const lunarDay = lunar.getDayInChinese() || "";
  const lunarMonth = `${lunar.getMonthInChinese()}月`;
  const lunarYear = `农历 · ${lunar.getYearInGanZhi()}年`;

  const holidayItem = holidays[dateKey(date)];
  const status = getHolidayStatus(solar, holidayItem);
  const isWeekend = date.getDay() === 0 || date.getDay() === 6;
  const isHoliday = Boolean(status.isHoliday);
  const isWork = Boolean(status.isWork);

  let statusLabel = "工作日";
  if (isWork) statusLabel = "调休上班";
  else if (isHoliday || isWeekend) statusLabel = "休假";

  const names = getFestivals(solar, holidayItem?.name);
  const festival = names.length > 0 ? names.join(" · ") : "无";

  const fullText = `${y} 年 ${solarDate} ${weekday}｜${lunarYear}${lunarMonth}${lunarDay}｜${statusLabel}｜今日节日 / 节气：${festival}`;

  return {
    solarDate,
    weekday,
    weekdaySubtitle,
    lunarDay,
    lunarMonth,
    lunarYear,
    statusLabel,
    isHoliday,
    isWork,
    festival,
    fullText,
  };
}
