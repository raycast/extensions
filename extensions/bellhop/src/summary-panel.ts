// The Raycast CLI compiles and packages this SwiftPM executable. We stream
// counts through stdin so no notification metadata is in process arguments.
import "swift:../BellhopPanel";
import {
  closeMainWindow,
  environment,
  getPreferenceValues,
  PopToRootType,
  showHUD,
} from "@raycast/api";
import path from "node:path";
import { presentPanel, startPanel, type FinishPanel } from "./lib/panel.ts";
import type { PanelContent } from "./lib/breakdown.ts";

/** Return to an empty Root Search after presenting an explicitly requested result. */
export const closeOptions = {
  clearRootSearch: true,
  popToRootType: PopToRootType.Immediate,
};

/**
 * Apply display preferences at the last boundary. Private mode removes sender rows
 * before either renderer sees them.
 */
function formatPanel(content: PanelContent): PanelContent {
  const { placement, appearance, duration, feedback } =
    getPreferenceValues<Preferences>();
  return {
    ...content,
    placement,
    appearance,
    duration,
    rows: feedback === "private" ? [] : content.rows,
  };
}

/**
 * Start a pending presentation only for slower clears. A failed launch leaves the final
 * fallback available.
 */
export function beginProgress(content: PanelContent): FinishPanel | undefined {
  try {
    return startPanel(
      path.join(
        environment.assetsPath,
        "compiled_raycast_swift",
        "BellhopPanel",
      ),
      formatPanel({ ...content, kind: "pending" }),
    );
  } catch {
    return undefined;
  }
}

/**
 * Finish a pending presentation or launch a new card. Fall back once to the HUD without
 * repeating the operation.
 */
export async function showDetailed(
  input: PanelContent,
  finish?: FinishPanel,
): Promise<void> {
  const start = performance.now();
  const content = formatPanel(input);
  const shown = await (
    finish
      ? finish(content)
      : presentPanel(
          path.join(
            environment.assetsPath,
            "compiled_raycast_swift",
            "BellhopPanel",
          ),
          content,
        )
  ).catch(() => false);
  if (environment.isDevelopment)
    console.log(
      JSON.stringify({
        summaryPanel: shown ? "visible" : "fallback",
        panelMs: Math.round(performance.now() - start),
      }),
    );
  if (shown) {
    await closeMainWindow(closeOptions);
  } else {
    const primary = content.rows[0];
    const extra = primary
      ? primary.name + (primary.count ? ` × ${primary.count}` : "")
      : content.subtitle;
    await showHUD(
      [content.title, content.warning ?? extra].filter(Boolean).join(" · "),
      closeOptions,
    );
  }
}

/** Static examples exercise the same helper without looking up any user data. */
const sample: PanelContent = {
  kind: "sample",
  title: "24 notifications cleared",
  subtitle: "Sample · 4 apps · 3 kept",
  rows: [
    { identifier: "com.apple.MobileSMS", name: "Messages", count: 12 },
    { identifier: "com.apple.mail", name: "Mail", count: 7 },
    { identifier: "com.apple.reminders", name: "Reminders", count: 3 },
    { identifier: "com.apple.iCal", name: "Calendar", count: 2 },
  ],
};

/**
 * Render a fixed clear example through the production presenter without touching
 * notification stores.
 */
export async function previewDetailed(): Promise<void> {
  await showDetailed(sample);
}

/** Show a clearly labeled Peek or activity example with synthetic identifiers and counts. */
export async function previewSample(kind: "peek" | "activity"): Promise<void> {
  if (kind === "peek") {
    await showDetailed({
      ...sample,
      kind,
      title: "24 notifications waiting",
      subtitle: "Sample · 4 apps · 3 protected",
      rows: sample.rows.map((row, i) => ({
        ...row,
        detail: ["2m", "15m", "1h", "5h"][i],
        kept: i === 2,
      })),
    });
    return;
  }
  await showDetailed({
    ...sample,
    kind,
    title: "168 notifications cleared",
    subtitle: "Sample · Last 7 days",
    series: {
      points: [12, 31, 8, 23, 0, 70, 24],
      first: "Mon",
      last: "Sun",
      peak: "Peak 70",
    },
    rows: sample.rows.map((row) => ({ ...row, count: row.count * 7 })),
  });
}
