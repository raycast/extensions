export const HISTORY_KEY = "history";

export type SearchType = "KOKO" | "KOEN" | "SIKO" | "SHOPPING" | "GENERAL";
export type DictSearchType = "KOKO" | "KOEN" | "SIKO";
export type SearchResultGroup = "match" | "related";
export type DictionaryPrimaryAction = "openInBrowser" | "copyWord";

export interface SearchResult {
  id: string;
  description?: string;
  meaning?: string;
  reading?: string;
  group?: SearchResultGroup;
  query: string;
  url: string;
  isNavigation?: boolean;
  isHistory?: boolean;
}

export interface NaverSearchPreferences {
  rememberSearchHistory: boolean;
  useClipboardFallback: boolean;
  dictionaryPrimaryAction: DictionaryPrimaryAction;
}

export interface SearchTypeConfig {
  name: string;
  searchURL: string;
  baseURL: string;
  isDict: boolean;
  placeholder: string;
}

export const SearchTypeDict: Record<SearchType, SearchTypeConfig> = {
  KOKO: {
    name: "Naver Korean Dictionary",
    searchURL: "https://ac-dict.naver.com/koko/ac?q_enc=utf-8&st=11&r_lt=11&q=",
    baseURL: "https://ko.dict.naver.com/#/search?range=all&query=",
    isDict: true,
    placeholder: "Search Naver Korean Dictionary...",
  },
  KOEN: {
    name: "Naver Korean-English Dictionary",
    searchURL: "https://ac-dict.naver.com/enko/ac?q_enc=utf-8&st=11&r_lt=11&q=",
    baseURL: "https://en.dict.naver.com/#/search?range=all&query=",
    isDict: true,
    placeholder: "Search Naver Korean-English Dictionary...",
  },
  SIKO: {
    name: "Naver Sino-Korean (Hanja) Dictionary",
    searchURL: "https://ac-dict.naver.com/ccko/ac?q_enc=utf-8&st=11&r_lt=11&q=",
    baseURL: "https://hanja.dict.naver.com/#/search?range=all&query=",
    isDict: true,
    placeholder: "Search Naver Sino-Korean (Hanja) Dictionary...",
  },
  SHOPPING: {
    name: "Naver Shopping",
    searchURL: "https://ac.shopping.naver.com/ac?frm='shopping'&q_enc='UTF-8'&st=111111&r_lt=111111&q=",
    baseURL: "https://search.shopping.naver.com/search/all?query=",
    isDict: false,
    placeholder: "Search Naver Shopping...",
  },
  GENERAL: {
    name: "Naver",
    searchURL:
      "https://ac.search.naver.com/nx/ac?con=1&frm=nv&ans=2&r_format=json&r_enc=UTF-8&r_unicode=0&t_koreng=1&run=2&rev=4&q_enc=UTF-8&st=100&q=",
    baseURL: "https://search.naver.com/search.naver?query=",
    isDict: false,
    placeholder: "Search Naver...",
  },
};
