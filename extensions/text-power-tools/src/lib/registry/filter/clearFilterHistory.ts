import { HistoryClearScope, isHistoryClearScope } from "../../transforms/historyFilter";
import { CommandDefinition } from "../../types";

export interface ClearHistoryParams {
  scope: HistoryClearScope;
  olderThanDays: number;
}

export function parseClearHistoryParams(params: Record<string, string | undefined>): ClearHistoryParams {
  const rawScope = params.scope?.trim();
  let scope: HistoryClearScope = "both";
  if (rawScope) {
    if (!isHistoryClearScope(rawScope)) {
      throw new Error(`Invalid scope "${rawScope}". Expected "both", "filter", or "extract".`);
    }
    scope = rawScope;
  }

  const rawDays = params.olderThanDays?.trim();
  const olderThanDays = rawDays ? Number(rawDays) : 0;
  if (!Number.isFinite(olderThanDays) || olderThanDays < 0) {
    throw new Error("Older Than Days must be a non-negative number.");
  }

  return { scope, olderThanDays };
}

export const clearFilterHistoryCommand: CommandDefinition = {
  id: "textPowerTools.clearFilterHistory",
  cliName: "cmd-clear-filter-history",
  title: "Clear Filter & Extract History",
  category: "Filter",
  kind: "clearHistory",
  keywords: ["clear", "history", "reset"],
  historyKeys: ["history.filterText-string", "history.extractInfo-filter", "history.extractInfo-replacement"],
  parameters: [
    {
      name: "scope",
      label: "Scope",
      type: "select",
      inline: false,
      requireExplicitValue: true,
      defaultValue: "both",
      options: [
        { title: "Filter & Extract History", value: "both" },
        { title: "Filter History Only", value: "filter" },
        { title: "Extract History Only", value: "extract" },
      ],
    },
    {
      name: "olderThanDays",
      label: "Older Than Days (0 = all)",
      type: "number",
      inline: false,
      defaultValue: "0",
      placeholder: "0",
    },
  ],
};
