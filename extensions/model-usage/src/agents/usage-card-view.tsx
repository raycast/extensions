import { createHash } from "crypto";
import * as fs from "fs";
import * as path from "path";
import { pathToFileURL } from "url";

import { Color, environment, List } from "@raycast/api";
import React from "react";

import type { AgentId } from "./types.ts";
import { getPercentageDisplayMode } from "./ui.tsx";
import { applyAgentMetricPrefs, type AgentMetricPrefs } from "./overview-metrics.ts";
import {
  buildUsageCard,
  renderUsageCardSvg,
  type MetadataEntry,
  type UsageCard,
  type UsageCardRow,
  type ValueTone,
} from "./usage-card.ts";

const CARD_DIR = "usage-cards";
/**
 * Each card embeds the font (~80 KB) and its name changes whenever a countdown ticks, so unused
 * cards are swept after an hour. A card in use is touched on each render and stays; a swept one
 * is simply written again the next time it's shown.
 */
const CARD_MAX_AGE_MS = 60 * 60 * 1000;
const SWEEP_EVERY_MS = 5 * 60 * 1000;

let lastSweep = 0;

/**
 * Flattens a provider's `<List.Item.Detail.Metadata>` tree into label and
 * separator entries. Every provider renderer builds its detail from those two
 * element types only, so this works for all of them without per-provider code.
 */
export function flattenMetadata(node: React.ReactNode): MetadataEntry[] {
  const entries: MetadataEntry[] = [];
  const visit = (child: React.ReactNode): void => {
    if (child === null || child === undefined || typeof child === "boolean") return;
    if (Array.isArray(child)) {
      child.forEach(visit);
      return;
    }
    if (!React.isValidElement(child)) return;

    const props = child.props as { title?: unknown; text?: unknown; children?: React.ReactNode };
    if (child.type === List.Item.Detail.Metadata.Separator) {
      entries.push({ kind: "separator" });
      return;
    }
    if (child.type === List.Item.Detail.Metadata.Label) {
      const tone = labelTone(props.text);
      entries.push({
        kind: "label",
        title: String(props.title ?? ""),
        text: labelText(props.text),
        ...(tone && { tone }),
      });
      return;
    }
    visit(props.children);
  };
  visit(node);
  return entries;
}

function labelText(value: unknown): string {
  if (typeof value === "string" || typeof value === "number") return String(value);
  if (value && typeof value === "object" && "value" in value) return String((value as { value: unknown }).value ?? "");
  return "";
}

function labelTone(value: unknown): ValueTone | undefined {
  if (!value || typeof value !== "object" || !("color" in value)) return undefined;
  const color = (value as { color?: unknown }).color;
  if (color === Color.Red) return "critical";
  if (color === Color.Orange || color === Color.Yellow) return "warning";
  return undefined;
}

/** A provider's detail rows as a card model (no image), e.g. to list its metrics. */
export function buildDetailCard(detail: React.ReactNode, header: Pick<UsageCard, "title"> = {}): UsageCard {
  return buildUsageCard(flattenMetadata(detail), getPercentageDisplayMode(), header);
}

/** Prepare one provider for either the overview grid or an individual detail. */
export function prepareUsageCard(options: {
  agentId: AgentId;
  detail: React.ReactNode;
  title?: string;
  insights?: UsageCardRow[];
  status?: string;
  /** When the numbers are from, shown beside the title. */
  updated?: string;
  metrics?: AgentMetricPrefs;
  /** Not connected or failing: a boxed message replaces the metrics. */
  notice?: UsageCard["notice"];
  /** The line under the title when there's a notice. */
  noticeLabel?: string;
}): UsageCard {
  const header = { title: options.title, updated: options.updated };
  if (options.notice) {
    const account = options.noticeLabel ?? "Not connected";
    return { ...header, account, sections: [], notice: options.notice, agentId: options.agentId };
  }
  let card: UsageCard = options.status
    ? { ...header, badge: options.status, sections: [] }
    : buildDetailCard(options.detail, header);
  if (!options.status && options.insights?.length) card.sections.push(options.insights);
  if (options.metrics) {
    card = applyAgentMetricPrefs(card, options.metrics);
  }
  // Avoid repeating the same placeholder on every window during the initial sampling period.
  const pace = card.sections.flat().filter((row) => row.group === "Usage pace");
  if (pace.length > 1 && pace.every((row) => row.value === "Learning pace…")) {
    const first = pace[0];
    card.sections = card.sections.map((section) =>
      section
        .filter((row) => row.group !== "Usage pace" || row === first)
        .map((row) => (row === first ? { ...row, label: "Forecast", value: "Needs 3 readings over 15 min" } : row)),
    );
  }
  return { ...card, agentId: options.agentId };
}

export function renderUsageCardMarkdown(cards: UsageCard[]): string {
  if (!cards.length) return "";
  return writeCardImage(renderUsageCardSvg(cards, { appearance: environment.appearance }));
}

// A markdown image cannot rely on external font URLs. Embed the local fonts
// once per file and retain the SVG's system fallbacks on native renderers.
let fontStyle: string | undefined;
function embedFonts(svg: string): string {
  if (fontStyle === undefined) {
    try {
      const face = (name: string, file: string) => {
        const data = fs.readFileSync(path.join(environment.assetsPath, file), "base64");
        return `@font-face{font-family:'${name}';font-weight:100 900;src:url(data:font/woff2;base64,${data}) format('woff2')}`;
      };
      fontStyle = `<style>${face("Geist", "geist.woff2")}</style>`;
    } catch {
      fontStyle = "";
    }
  }
  return svg.replace(">", ">" + fontStyle);
}

/** Cards written in the last minute, by content: re-renders (each arrow-key move) skip the hash and disk. */
const recentCards = new Map<string, { markdown: string; at: number }>();
const RECENT_CARD_MS = 60 * 1000;

function writeCardImage(image: { svg: string; width: number; height: number }): string {
  const now = Date.now();
  const recent = recentCards.get(image.svg);
  if (recent && now - recent.at < RECENT_CARD_MS) return recent.markdown;
  const markdown = writeCardFile(image);
  if (markdown) {
    if (recentCards.size >= 64) recentCards.delete(recentCards.keys().next().value!);
    recentCards.set(image.svg, { markdown, at: now });
  }
  return markdown;
}

function writeCardFile({ svg, width, height }: { svg: string; width: number; height: number }): string {
  const dir = path.join(environment.supportPath, CARD_DIR);
  // Content-addressed name: Raycast caches images by URL, so a changed card needs a new one.
  const file = path.join(dir, `${createHash("sha1").update(svg).digest("hex").slice(0, 16)}.svg`);
  try {
    fs.mkdirSync(dir, { recursive: true });
    sweepOldCards(dir);
    if (fs.existsSync(file)) {
      const now = new Date();
      fs.utimesSync(file, now, now);
    } else {
      fs.writeFileSync(file, embedFonts(svg));
    }
  } catch {
    return "";
  }
  return `![](${pathToFileURL(file).href}?raycast-width=${width}&raycast-height=${height})`;
}

function sweepOldCards(dir: string): void {
  const now = Date.now();
  if (now - lastSweep < SWEEP_EVERY_MS) return;
  lastSweep = now;
  const cutoff = now - CARD_MAX_AGE_MS;
  for (const name of fs.readdirSync(dir)) {
    const file = path.join(dir, name);
    try {
      if (fs.statSync(file).mtimeMs < cutoff) fs.unlinkSync(file);
    } catch {
      // Another command may have swept it already.
    }
  }
}
