import { getPreferenceValues, open, showHUD } from "@raycast/api";
import { showFailureToast } from "@raycast/utils";
import { BookmarksResponse } from "./types";

export default async function Command() {
  const { token } = getPreferenceValues<Preferences>();
  const pageSize = 50;
  async function fetchPage(page: number): Promise<BookmarksResponse & { count: number }> {
    const response = await fetch(`https://api.raindrop.io/rest/v1/raindrops/0?perpage=${pageSize}&page=${page}`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    if (!response.ok) throw new Error(`Raindrop returned HTTP ${response.status}`);
    const data = await response.json();
    if (!Number.isSafeInteger(data.count) || data.count < 0 || !Array.isArray(data.items))
      throw new Error("Invalid bookmark response");
    return data;
  }

  try {
    const first = await fetchPage(0);
    if (!first.count) return await showHUD("No bookmarks found");
    const index = Math.floor(Math.random() * first.count);
    const page = Math.floor(index / pageSize);
    const { items } = page ? await fetchPage(page) : first;
    const link = items[index % pageSize]?.link;
    if (!link || !["http:", "https:"].includes(new URL(link).protocol))
      throw new Error("No web link available. Try again.");
    await open(link);
  } catch (error) {
    await showFailureToast(error, { title: "Cannot Open Random Bookmark" });
  }
}
