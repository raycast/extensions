import { performCreate } from "../create-flow";
import { showFailure } from "../feedback";
import { getTargetFolder } from "../finder/target";
import { getPrefs } from "../prefs";
import { raycastStorage } from "../storage/kv";
import { starterContent } from "../templates/content";
import { planQuickFile } from "../templates/quick";
import { allTemplates, findTemplate } from "../templates/registry";
import type { FileTemplate } from "../templates/types";
import { createTypeUsageStore } from "../templates/usage";
import { createUserTemplateStore } from "../templates/custom";

/** Creates a file in the Finder folder from a typed name such as notes.md; an empty name uses the defaults. */
export async function quickNewFile(name: string) {
  const prefs = getPrefs();
  try {
    const target = await getTargetFolder(prefs.defaultFolder);
    const templates = allTemplates(prefs.customExtensions, await createUserTemplateStore(raycastStorage).read());
    const usage = await createTypeUsageStore(raycastStorage).read();
    const fallback = findTemplate(templates, "txt") as FileTemplate;
    const defaultTemplate = findTemplate(templates, usage.defaultType ?? prefs.defaultType) ?? fallback;
    const plan = planQuickFile(name, templates, defaultTemplate, prefs.defaultFileName);
    await performCreate(
      {
        kind: "file",
        dir: target.path,
        name: plan.name,
        content: starterContent(plan.template, plan.name, target.path, prefs.includeStarterContent),
        executable: plan.template?.executable,
      },
      prefs,
      { templateId: plan.template?.id },
    );
  } catch (error) {
    await showFailure(error);
  }
}
