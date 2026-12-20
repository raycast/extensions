import { getPageComponent } from "./api/client";
import { ComponentImpact, impactLabels } from "./api/schema";

export function parseDate(date?: string) {
  if (!date) return undefined;
  const parsed = new Date(date);
  if (isNaN(parsed.getTime())) throw new Error(`Invalid date: ${date}`);
  return parsed;
}

/** "API: Major outage, Website: Operational". Falls back to the ID when the name can't be loaded. */
export async function describeImpacts(impacts: ComponentImpact[] = []) {
  const descriptions = await Promise.all(
    impacts.map(async ({ pageComponentId, impact }) => {
      const name = await getPageComponent(pageComponentId).then(
        (component) => component.name,
        () => `Component ${pageComponentId}`,
      );
      return `${name}: ${impactLabels[impact]}`;
    }),
  );
  return descriptions.join(", ");
}
