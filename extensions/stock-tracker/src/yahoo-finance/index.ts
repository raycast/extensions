import { search } from "./search";
export type { SearchResult } from "./search";
import { quote, currentPriceInfo } from "./quote";
export type { PriceInfo, Quote } from "./quote";

export default {
  search,
  quote,
  currentPriceInfo,
};
