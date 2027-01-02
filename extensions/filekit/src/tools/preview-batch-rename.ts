import { readdir } from "node:fs/promises";
import { join } from "node:path";
import { DEFAULT_RULES, planRenames, type CaseMode, usesMetadata } from "../lib/rename/plan";
import { readRenameMetadata } from "../lib/media/rename-metadata";
import { toolFolder } from "../lib/tools/common";

type Input = {
  /** Folder whose files to rename. */
  folder: string;
  /** Only files whose name contains this text. */
  only?: string;
  /** Text to find in names (replaced by "replace"). */
  find?: string;
  /** Text to put in place of "find", used exactly as written. Leave empty to remove the found text. */
  replace?: string;
  /** New name pattern. Tokens: {name} {n} {date} {parent} {taken} {camera} {artist} {album} {title}. */
  template?: string;
  /** keep, lower, upper, title, sentence, kebab, snake or camel. */
  caseMode?: string;
};

/** Shows the new names a batch rename would give. Changes nothing; a workflow Rename step applies it. */
export default async function tool(input: Input) {
  const dir = toolFolder(input.folder);
  const names = (await readdir(dir)).filter(
    (n) => !n.startsWith(".") && (!input.only || n.toLowerCase().includes(input.only.toLowerCase())),
  );
  const items = names.slice(0, 200).map((n) => ({ path: join(dir, n), isDirectory: false }));
  const rules = {
    ...DEFAULT_RULES,
    find: input.find ?? "",
    replace: input.replace ?? "",
    template: input.template || "{name}",
    caseMode: (["keep", "lower", "upper", "title", "sentence", "kebab", "snake", "camel"].includes(input.caseMode ?? "")
      ? input.caseMode
      : "keep") as CaseMode,
    pad: 2,
  };
  const metadata = usesMetadata(rules.template) ? await readRenameMetadata(items.map((i) => i.path)) : undefined;
  const plan = planRenames(items, rules, { listing: new Map([[dir, await readdir(dir)]]), metadata });
  return {
    changes: plan.filter((p) => p.status === "ok").length,
    problems: plan.filter((p) => p.status === "error").map((p) => ({ name: p.oldName, reason: p.reason })),
    renames: plan
      .filter((p) => p.status === "ok")
      .slice(0, 60)
      .map((p) => ({ from: p.oldName, to: p.newName })),
  };
}
