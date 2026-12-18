import { readdir } from "node:fs/promises";
import { compileFilter } from "../lib/filter/filter";
import { planOrganize, summarizeOrganize } from "../lib/organize/plan";
import { PRESET_RULES } from "../lib/organize/rules";
import { scanAll } from "../lib/scan/walk";
import { toolFolder } from "../lib/tools/common";

type Input = {
  /** The folder to organize, such as "~/Downloads". */
  folder: string;
  /** How to sort: "type", "month", "extension", "screenshots", "installers", "archives" or "old files". */
  by: string;
};

/** Shows where each file would go if the folder were organized. Changes nothing; a workflow Organize step applies it. */
export default async function tool(input: Input) {
  const root = toolFolder(input.folder);
  const by = input.by.toLowerCase();
  const rule =
    PRESET_RULES.find((r) => r.name.toLowerCase().includes(by) || r.id.includes(by.replace(/\s+/g, "-"))) ??
    PRESET_RULES[0];
  const { entries } = await scanAll(root, { maxDepth: rule.filter.recursive ? undefined : 0 });
  const plan = await planOrganize(root, entries.filter(compileFilter(rule.filter)), rule, (d) =>
    readdir(d).catch(() => undefined),
  );
  return {
    rule: rule.name,
    summary: summarizeOrganize(plan),
    moves: plan
      .filter((p) => p.status === "move" || p.status === "rename")
      .slice(0, 60)
      .map((p) => ({ file: p.from.slice(root.length + 1), to: `${p.toRel}/${p.toName}` })),
  };
}
