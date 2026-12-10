// Regenerates the Agent Usage widget's "Agent 1/2/3" dropdown options in
// package.json from WIDGET_METRICS. Run after adding a provider or metric:
//   node --experimental-strip-types scripts/sync-widget-preferences.ts
import fs from "node:fs";

import { buildWidgetAgentDropdownData } from "../src/agents/widget-metrics.ts";

const file = new URL("../package.json", import.meta.url);
const pkg = JSON.parse(fs.readFileSync(file, "utf8"));
const data = buildWidgetAgentDropdownData();

for (const widget of pkg.widgets ?? []) {
  for (const preference of widget.preferences ?? []) {
    if (/^widgetAgent\d$/.test(preference.name)) preference.data = data;
  }
}

fs.writeFileSync(file, `${JSON.stringify(pkg, null, 2)}\n`);
console.log(`Synced ${data.length} widget agent options`);
