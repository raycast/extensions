import { Icon } from "@raycast/api";
import { cachedFoodCourts } from "../lib/foodcourts";
import { readMyCourts } from "../lib/my-courts";

type Item = { title: string; content: string; description?: string; icon?: string };

/** The food courts in the AI Chat `@` menu, yours first. Isthara has fewer than 50, so Raycast filters the list. */
export default async function (): Promise<Item[]> {
  const [courts, mine] = await Promise.all([cachedFoodCourts(), readMyCourts()]);
  const picked = new Set(mine);
  return [...courts]
    .sort((a, b) => Number(picked.has(b.id)) - Number(picked.has(a.id)))
    .slice(0, 50)
    .map((c) => ({
      title: c.title,
      description: c.location,
      icon: c.deliveryOnly ? Icon.Car : Icon.Building,
      content: [
        `Isthara food court "${c.title}" (foodCourtId ${c.id})`,
        c.location ? `Location: ${c.location}` : "",
        c.deliveryOnly ? "Delivery only: order in the Isthara app" : "",
      ]
        .filter(Boolean)
        .join("\n"),
    }));
}
