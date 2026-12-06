import type { LaunchProps } from "@raycast/api";
import { performCreate } from "./lib/create-flow";
import { showFailure } from "./lib/feedback";
import { getTargetFolder } from "./lib/finder/target";
import { getPrefs } from "./lib/prefs";
import { raycastStorage } from "./lib/storage/kv";
import { starterContent } from "./lib/templates/content";
import { planQuickFile } from "./lib/templates/quick";
import { allTemplates, findTemplate } from "./lib/templates/registry";
import type { FileTemplate } from "./lib/templates/types";
import { createTypeUsageStore } from "./lib/templates/usage";
import { createUserTemplateStore } from "./lib/templates/custom";

export default async function Command(props: LaunchProps<{ arguments: Arguments.QuickNewFile }>) {
  const prefs = getPrefs();
  try {
    const target = await getTargetFolder(prefs.defaultFolder);
    const templates = allTemplates(prefs.customExtensions, await createUserTemplateStore(raycastStorage).read());
    const usage = await createTypeUsageStore(raycastStorage).read();
    const fallback = findTemplate(templates, "txt") as FileTemplate;
    const defaultTemplate = findTemplate(templates, usage.defaultType ?? prefs.defaultType) ?? fallback;
    const plan = planQuickFile(props.arguments.name ?? "", templates, defaultTemplate, prefs.defaultFileName);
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
