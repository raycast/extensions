import { getPreferenceValues } from "@raycast/api";

export type UiLanguage = "en" | "ru";

interface LanguagePreferences {
  language?: "auto" | "en" | "ru";
}

export interface CountryDictionaryItem {
  flag: string;
  en: string;
  ru: string;
  ruAliases: string[];
  enAliases: string[];
  preset?: boolean;
}

export const COUNTRY_DICTIONARY: CountryDictionaryItem[] = [
  {
    flag: "🇳🇱",
    en: "Netherlands",
    ru: "Нидерланды",
    ruAliases: ["Нидерланды", "Голландия"],
    enAliases: ["Netherlands", "Holland"],
    preset: true,
  },
  {
    flag: "🇩🇪",
    en: "Germany",
    ru: "Германия",
    ruAliases: ["Германия"],
    enAliases: ["Germany"],
    preset: true,
  },
  {
    flag: "🇫🇮",
    en: "Finland",
    ru: "Финляндия",
    ruAliases: ["Финляндия"],
    enAliases: ["Finland"],
    preset: true,
  },
  {
    flag: "🇸🇬",
    en: "Singapore",
    ru: "Сингапур",
    ruAliases: ["Сингапур"],
    enAliases: ["Singapore"],
    preset: true,
  },
  {
    flag: "🇺🇸",
    en: "United States",
    ru: "США",
    ruAliases: ["Соединенные Штаты", "Соединённые Штаты", "США", "Америка"],
    enAliases: ["United States", "USA"],
    preset: true,
  },
  {
    flag: "🇬🇧",
    en: "United Kingdom",
    ru: "Великобритания",
    ruAliases: ["Великобритания", "Британия", "Англия"],
    enAliases: ["United Kingdom", "Great Britain", "England", "UK"],
    preset: true,
  },
  {
    flag: "🇫🇷",
    en: "France",
    ru: "Франция",
    ruAliases: ["Франция"],
    enAliases: ["France"],
    preset: true,
  },
  {
    flag: "🇸🇪",
    en: "Sweden",
    ru: "Швеция",
    ruAliases: ["Швеция"],
    enAliases: ["Sweden"],
    preset: true,
  },
  {
    flag: "🇨🇭",
    en: "Switzerland",
    ru: "Швейцария",
    ruAliases: ["Швейцария"],
    enAliases: ["Switzerland"],
    preset: true,
  },
  {
    flag: "🇵🇱",
    en: "Poland",
    ru: "Польша",
    ruAliases: ["Польша"],
    enAliases: ["Poland"],
    preset: true,
  },
  {
    flag: "🇦🇹",
    en: "Austria",
    ru: "Австрия",
    ruAliases: ["Австрия"],
    enAliases: ["Austria"],
    preset: true,
  },
  {
    flag: "🇹🇷",
    en: "Turkey",
    ru: "Турция",
    ruAliases: ["Турция"],
    enAliases: ["Turkey", "Türkiye"],
    preset: true,
  },
  {
    flag: "🇪🇪",
    en: "Estonia",
    ru: "Эстония",
    ruAliases: ["Эстония"],
    enAliases: ["Estonia"],
    preset: true,
  },
  {
    flag: "🇱🇻",
    en: "Latvia",
    ru: "Латвия",
    ruAliases: ["Латвия"],
    enAliases: ["Latvia"],
    preset: true,
  },
  {
    flag: "🇱🇹",
    en: "Lithuania",
    ru: "Литва",
    ruAliases: ["Литва"],
    enAliases: ["Lithuania"],
    preset: true,
  },
  {
    flag: "🇨🇿",
    en: "Czechia",
    ru: "Чехия",
    ruAliases: ["Чешская Республика", "Чехия"],
    enAliases: ["Czech Republic", "Czechia"],
    preset: true,
  },
  {
    flag: "🇪🇸",
    en: "Spain",
    ru: "Испания",
    ruAliases: ["Испания"],
    enAliases: ["Spain"],
    preset: true,
  },
  {
    flag: "🇮🇹",
    en: "Italy",
    ru: "Италия",
    ruAliases: ["Италия"],
    enAliases: ["Italy"],
    preset: true,
  },
  {
    flag: "🇰🇿",
    en: "Kazakhstan",
    ru: "Казахстан",
    ruAliases: ["Казахстан"],
    enAliases: ["Kazakhstan"],
    preset: true,
  },
  {
    flag: "🇯🇵",
    en: "Japan",
    ru: "Япония",
    ruAliases: ["Япония"],
    enAliases: ["Japan"],
    preset: true,
  },
  {
    flag: "🇨🇦",
    en: "Canada",
    ru: "Канада",
    ruAliases: ["Канада"],
    enAliases: ["Canada"],
    preset: true,
  },
  {
    flag: "🇦🇪",
    en: "UAE",
    ru: "ОАЭ",
    ruAliases: ["Объединенные Арабские Эмираты", "Объединённые Арабские Эмираты", "Эмираты", "ОАЭ"],
    enAliases: ["United Arab Emirates", "UAE"],
    preset: true,
  },
  {
    flag: "🇰🇷",
    en: "South Korea",
    ru: "Южная Корея",
    ruAliases: ["Южная Корея", "Корея"],
    enAliases: ["South Korea", "Korea"],
  },
  {
    flag: "🇭🇰",
    en: "Hong Kong",
    ru: "Гонконг",
    ruAliases: ["Гонконг"],
    enAliases: ["Hong Kong"],
  },
  {
    flag: "🇮🇱",
    en: "Israel",
    ru: "Израиль",
    ruAliases: ["Израиль"],
    enAliases: ["Israel"],
  },
  {
    flag: "🇧🇬",
    en: "Bulgaria",
    ru: "Болгария",
    ruAliases: ["Болгария"],
    enAliases: ["Bulgaria"],
  },
  {
    flag: "🇷🇴",
    en: "Romania",
    ru: "Румыния",
    ruAliases: ["Румыния"],
    enAliases: ["Romania"],
  },
  {
    flag: "🇷🇸",
    en: "Serbia",
    ru: "Сербия",
    ruAliases: ["Сербия"],
    enAliases: ["Serbia"],
  },
  {
    flag: "🇭🇺",
    en: "Hungary",
    ru: "Венгрия",
    ruAliases: ["Венгрия"],
    enAliases: ["Hungary"],
  },
  {
    flag: "🇮🇳",
    en: "India",
    ru: "Индия",
    ruAliases: ["Индия"],
    enAliases: ["India"],
  },
  {
    flag: "🇳🇴",
    en: "Norway",
    ru: "Норвегия",
    ruAliases: ["Норвегия"],
    enAliases: ["Norway"],
  },
  {
    flag: "🇩🇰",
    en: "Denmark",
    ru: "Дания",
    ruAliases: ["Дания"],
    enAliases: ["Denmark"],
  },
  {
    flag: "🇧🇪",
    en: "Belgium",
    ru: "Бельгия",
    ruAliases: ["Бельгия"],
    enAliases: ["Belgium"],
  },
  {
    flag: "🇮🇪",
    en: "Ireland",
    ru: "Ирландия",
    ruAliases: ["Ирландия"],
    enAliases: ["Ireland"],
  },
  {
    flag: "🇵🇹",
    en: "Portugal",
    ru: "Португалия",
    ruAliases: ["Португалия"],
    enAliases: ["Portugal"],
  },
  {
    flag: "🇬🇷",
    en: "Greece",
    ru: "Греция",
    ruAliases: ["Греция"],
    enAliases: ["Greece"],
  },
  {
    flag: "🇨🇾",
    en: "Cyprus",
    ru: "Кипр",
    ruAliases: ["Кипр"],
    enAliases: ["Cyprus"],
  },
  {
    flag: "🇬🇪",
    en: "Georgia",
    ru: "Грузия",
    ruAliases: ["Грузия"],
    enAliases: ["Georgia"],
  },
  {
    flag: "🇦🇲",
    en: "Armenia",
    ru: "Армения",
    ruAliases: ["Армения"],
    enAliases: ["Armenia"],
  },
  {
    flag: "🇲🇩",
    en: "Moldova",
    ru: "Молдова",
    ruAliases: ["Молдавия", "Молдова"],
    enAliases: ["Moldova"],
  },
  {
    flag: "🇧🇷",
    en: "Brazil",
    ru: "Бразилия",
    ruAliases: ["Бразилия"],
    enAliases: ["Brazil"],
  },
  {
    flag: "🇦🇷",
    en: "Argentina",
    ru: "Аргентина",
    ruAliases: ["Аргентина"],
    enAliases: ["Argentina"],
  },
  {
    flag: "🇦🇺",
    en: "Australia",
    ru: "Австралия",
    ruAliases: ["Австралия"],
    enAliases: ["Australia"],
  },
  {
    flag: "🇮🇸",
    en: "Iceland",
    ru: "Исландия",
    ruAliases: ["Исландия"],
    enAliases: ["Iceland"],
  },
  {
    flag: "🇱🇺",
    en: "Luxembourg",
    ru: "Люксембург",
    ruAliases: ["Люксембург"],
    enAliases: ["Luxembourg"],
  },
  {
    flag: "🇸🇰",
    en: "Slovakia",
    ru: "Словакия",
    ruAliases: ["Словакия"],
    enAliases: ["Slovakia"],
  },
  {
    flag: "🇸🇮",
    en: "Slovenia",
    ru: "Словения",
    ruAliases: ["Словения"],
    enAliases: ["Slovenia"],
  },
  {
    flag: "🇭🇷",
    en: "Croatia",
    ru: "Хорватия",
    ruAliases: ["Хорватия"],
    enAliases: ["Croatia"],
  },
  {
    flag: "🇷🇺",
    en: "Russia",
    ru: "Россия",
    ruAliases: ["Россия", "РФ"],
    enAliases: ["Russia"],
  },
];

const CITY_PAIRS: Array<{ en: string; ru: string; flag: string }> = [
  { en: "Amsterdam", ru: "Амстердам", flag: "🇳🇱" },
  { en: "Frankfurt", ru: "Франкфурт", flag: "🇩🇪" },
  { en: "Berlin", ru: "Берлин", flag: "🇩🇪" },
  { en: "Helsinki", ru: "Хельсинки", flag: "🇫🇮" },
  { en: "New York", ru: "Нью-Йорк", flag: "🇺🇸" },
  { en: "Los Angeles", ru: "Лос-Анджелес", flag: "🇺🇸" },
  { en: "Miami", ru: "Майами", flag: "🇺🇸" },
  { en: "Dallas", ru: "Даллас", flag: "🇺🇸" },
  { en: "London", ru: "Лондон", flag: "🇬🇧" },
  { en: "Paris", ru: "Париж", flag: "🇫🇷" },
  { en: "Stockholm", ru: "Стокгольм", flag: "🇸🇪" },
  { en: "Zurich", ru: "Цюрих", flag: "🇨🇭" },
  { en: "Geneva", ru: "Женева", flag: "🇨🇭" },
  { en: "Warsaw", ru: "Варшава", flag: "🇵🇱" },
  { en: "Vienna", ru: "Вена", flag: "🇦🇹" },
  { en: "Istanbul", ru: "Стамбул", flag: "🇹🇷" },
  { en: "Tallinn", ru: "Таллин", flag: "🇪🇪" },
  { en: "Riga", ru: "Рига", flag: "🇱🇻" },
  { en: "Vilnius", ru: "Вильнюс", flag: "🇱🇹" },
  { en: "Prague", ru: "Прага", flag: "🇨🇿" },
  { en: "Madrid", ru: "Мадрид", flag: "🇪🇸" },
  { en: "Barcelona", ru: "Барселона", flag: "🇪🇸" },
  { en: "Milan", ru: "Милан", flag: "🇮🇹" },
  { en: "Rome", ru: "Рим", flag: "🇮🇹" },
  { en: "Almaty", ru: "Алматы", flag: "🇰🇿" },
  { en: "Astana", ru: "Астана", flag: "🇰🇿" },
  { en: "Tokyo", ru: "Токио", flag: "🇯🇵" },
  { en: "Toronto", ru: "Торонто", flag: "🇨🇦" },
  { en: "Dubai", ru: "Дубай", flag: "🇦🇪" },
  { en: "Seoul", ru: "Сеул", flag: "🇰🇷" },
  { en: "Tel Aviv", ru: "Тель-Авив", flag: "🇮🇱" },
  { en: "Sofia", ru: "София", flag: "🇧🇬" },
  { en: "Bucharest", ru: "Бухарест", flag: "🇷🇴" },
  { en: "Belgrade", ru: "Белград", flag: "🇷🇸" },
  { en: "Budapest", ru: "Будапешт", flag: "🇭🇺" },
  { en: "Moscow", ru: "Москва", flag: "🇷🇺" },
  { en: "Saint Petersburg", ru: "Санкт-Петербург", flag: "🇷🇺" },
];

function escapeRegExp(str: string): string {
  return str.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function buildReplacementPairs(targetLang: UiLanguage): Array<{ from: string; to: string }> {
  const pairs: Array<{ from: string; to: string }> = [];
  for (const item of COUNTRY_DICTIONARY) {
    if (targetLang === "en") {
      for (const alias of item.ruAliases) {
        pairs.push({ from: alias, to: item.en });
      }
    } else {
      for (const alias of item.enAliases) {
        pairs.push({ from: alias, to: item.ru });
      }
    }
  }
  for (const city of CITY_PAIRS) {
    if (targetLang === "en") {
      pairs.push({ from: city.ru, to: city.en });
    } else {
      pairs.push({ from: city.en, to: city.ru });
    }
  }
  // Sort longest source phrase first so "Южная Корея" replaces before "Корея"
  pairs.sort((a, b) => b.from.length - a.from.length);
  return pairs;
}

const RU_TO_EN_PAIRS = buildReplacementPairs("en");
const EN_TO_RU_PAIRS = buildReplacementPairs("ru");

/**
 * Detects Raycast's UI language ("en" by default; switches to "ru" when Raycast / host UI locale is Russian,
 * or when overridden in extension preferences).
 */
export function getUiLanguage(): UiLanguage {
  try {
    const prefs = getPreferenceValues<LanguagePreferences>();
    if (prefs.language === "en" || prefs.language === "ru") {
      return prefs.language;
    }
  } catch {
    // Ignore when called outside Raycast command context in tests
  }

  const envLocale =
    process.env.RAYCAST_LOCALE ||
    process.env.RAYCAST_LANGUAGE ||
    process.env.LC_MESSAGES ||
    process.env.LANGUAGE ||
    process.env.LANG ||
    Intl.DateTimeFormat().resolvedOptions().locale ||
    "en";

  return envLocale.toLowerCase().startsWith("ru") ? "ru" : "en";
}

export function stripFlagEmoji(name: string): string {
  return name.replace(/^[\u{1F1E6}-\u{1F1FF}]{2}\s*/u, "").trim();
}

/**
 * Translates any country / city portion of a Happ server title into the target UI language ("en" or "ru"),
 * while preserving suffixes, server numbers, or tags (e.g. "Сингапур" -> "Singapore", "Германия #2" -> "Germany #2").
 */
export function localizeServerName(rawName: string, lang: UiLanguage = getUiLanguage()): string {
  const cleaned = stripFlagEmoji(rawName) || rawName.trim();
  const pairs = lang === "en" ? RU_TO_EN_PAIRS : EN_TO_RU_PAIRS;

  let result = cleaned;
  for (const { from, to } of pairs) {
    // Match whole word using Unicode letter boundaries so partial substrings inside words aren't broken
    const pattern = new RegExp(`(?<!\\p{L})${escapeRegExp(from)}(?!\\p{L})`, "giu");
    if (pattern.test(result)) {
      result = result.replace(pattern, to);
    }
  }
  return result;
}

export function hasCyrillic(text: string): boolean {
  return /[а-яёА-ЯЁ]/.test(text);
}

export function detectFlagForName(rawName: string): string {
  const flagMatch = rawName.match(/[\u{1F1E6}-\u{1F1FF}]{2}/u);
  if (flagMatch) {
    return flagMatch[0];
  }
  const lower = rawName.toLowerCase();
  for (const item of COUNTRY_DICTIONARY) {
    if (
      item.ruAliases.some((a) => lower.includes(a.toLowerCase())) ||
      item.enAliases.some((a) => lower.includes(a.toLowerCase()))
    ) {
      return item.flag;
    }
  }
  for (const city of CITY_PAIRS) {
    if (lower.includes(city.ru.toLowerCase()) || lower.includes(city.en.toLowerCase())) {
      return city.flag;
    }
  }
  return "🌐";
}

export function getUiStrings(lang: UiLanguage = getUiLanguage()) {
  if (lang === "ru") {
    return {
      connected: "Подключено",
      disconnected: "Отключено",
      selected: "Выбрано",
      notInstalled: "Не установлен",
      checking: "Проверка...",
      vpnConnection: "VPN-подключение",
      statusAndCountry: "Статус и страна",
      vpnControls: "Управление VPN",
      routingAndWindow: "Роутинг и окно",
      connectVpn: "Подключить VPN",
      disconnectVpn: "Отключить VPN",
      selectCountry: "Выбрать страну",
      pingTest: "Тест пинга (все страны)",
      allSubscriptions: "Все подписки",
      subscriptionsSection: "Подписки",
      subscriptionPrefix: "Подписка",
      quickCountryPresets: "Быстрый выбор страны",
      connectToLowestPing: "Подключиться к минимальному пингу",
      fastestTag: "Быстрейший",
      lowestInSubTag: "Лучший в подписке",
      openHappWindow: "Открыть окно Happ",
      enableRouting: "Включить роутинг",
      disableRouting: "Выключить роутинг",
      closeHapp: "Закрыть Happ",
      alreadyConnected: "Happ VPN уже подключён",
      alreadyDisconnected: "Happ VPN уже отключён",
      vpnConnectedHud: "Happ VPN подключён",
      vpnDisconnectedHud: "Happ VPN отключён",
      connectingToast: "Подключение Happ VPN...",
      disconnectingToast: "Отключение Happ VPN...",
    };
  }

  return {
    connected: "Connected",
    disconnected: "Disconnected",
    selected: "Selected",
    notInstalled: "Not Installed",
    checking: "Checking...",
    vpnConnection: "VPN Connection",
    statusAndCountry: "Status & Country",
    vpnControls: "VPN Controls",
    routingAndWindow: "Routing & Window",
    connectVpn: "Connect VPN",
    disconnectVpn: "Disconnect VPN",
    selectCountry: "Select Country",
    pingTest: "Test Ping (All Countries)",
    allSubscriptions: "All Subscriptions",
    subscriptionsSection: "Subscriptions",
    subscriptionPrefix: "Subscription",
    quickCountryPresets: "Quick Country Presets",
    connectToLowestPing: "Connect to Lowest Ping",
    fastestTag: "Fastest",
    lowestInSubTag: "Lowest in Sub",
    openHappWindow: "Open Happ Window",
    enableRouting: "Enable Routing",
    disableRouting: "Disable Routing",
    closeHapp: "Close Happ",
    alreadyConnected: "Happ VPN is already connected",
    alreadyDisconnected: "Happ VPN is already disconnected",
    vpnConnectedHud: "Happ VPN Connected",
    vpnDisconnectedHud: "Happ VPN Disconnected",
    connectingToast: "Connecting Happ VPN...",
    disconnectingToast: "Disconnecting Happ VPN...",
  };
}
