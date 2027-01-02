import type { Category, Config } from "./types.ts";
import { combineEffectiveRules, parseSitesText } from "./validate.ts";

export function ruleDraft(config: Config, categories: Category[]) {
  const rules = combineEffectiveRules(config, categories);
  return { config, apps: rules.apps, sitesText: rules.sites.join("\n") };
}

type Draft = ReturnType<typeof ruleDraft>;

function reconcile(visible: string[], explicit: string[], inherited: string[], excluded: string[] = []) {
  const selected = new Set(visible);
  const supplied = new Set(inherited);
  const own = new Set(explicit);
  return {
    explicit: visible.filter((v) => own.has(v) || !supplied.has(v)),
    excluded: [...new Set([...excluded, ...inherited])].filter((v) => !selected.has(v)),
  };
}

// Reconcile against the old selection before replacing it. An entry added
// manually before selecting a category stays explicit when it is deselected.
export function editedRules({ config, apps, sitesText }: Draft, categories: Category[]): Config {
  const inherited = combineEffectiveRules({ ...config, apps: [], sites: [], exclusions: undefined }, categories);
  const a = reconcile(apps, config.apps, inherited.apps, config.exclusions?.apps);
  const w = reconcile(parseSitesText(sitesText).sites, config.sites, inherited.sites, config.exclusions?.sites);
  const exclusions = a.excluded.length || w.excluded.length ? { apps: a.excluded, sites: w.excluded } : undefined;
  return { ...config, apps: a.explicit, sites: w.explicit, exclusions };
}

export function changeCategories(draft: Draft, categories: Category[], categoryIds: string[]) {
  const config = editedRules(draft, categories);
  const next = ruleDraft({ ...config, categoryIds }, categories);
  // Keep unfinished website input editable across category changes.
  const { invalid } = parseSitesText(draft.sitesText);
  next.sitesText = [next.sitesText, ...invalid].filter(Boolean).join("\n");
  return next;
}
