import giphy from "../models/giphy";
import klipy from "../models/klipy";
import dedupe from "./dedupe";

export type TrendingProvider = "giphy" | "klipy";

export async function getWidgetTrending(provider: TrendingProvider) {
  const api = provider === "klipy" ? await klipy() : await giphy();
  const { results } = await api.trending({ limit: 12 });
  return dedupe(results)
    .filter((gif) => gif.id && gif.gif_url)
    .slice(0, 12);
}
