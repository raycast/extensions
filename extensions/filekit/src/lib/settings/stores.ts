import { createDestinationsStore } from "../destinations";
import { createScaffoldStore } from "../scaffold/engine";
import { raycastStorage } from "../storage/kv";
import { createUserTemplateStore } from "../templates/custom";
import { createTypeUsageStore } from "../templates/usage";
import { createWorkflowStore } from "../workflows/engine";
import type { BundleParts } from "./bundle";
import { createRuleStore } from "../organize/rules";
import { createHomeStore } from "../home/state";
import { recentTagsSpec } from "../macos/tags";
import { journalSpec } from "../operations/journal";
import { createVersionedStore } from "../storage/versioned";
import { createRunStore } from "../workflows/history";
import { createMediaPresetStore } from "../media/presets";
import { createSavedSearchStore } from "../search/saved";
import { createProfileStore } from "../sync/profiles";

export async function readAllSettings(includeHistory = false): Promise<BundleParts> {
  const [templates, scaffolds, workflows, destinations, typeUsage, organizeRules] = await Promise.all([
    createUserTemplateStore(raycastStorage).read(),
    createScaffoldStore(raycastStorage).read(),
    createWorkflowStore(raycastStorage).read(),
    createDestinationsStore(raycastStorage).read(),
    createTypeUsageStore(raycastStorage).read(),
    createRuleStore(raycastStorage).read(),
  ]);
  const [recentTags, home, mediaPresets, savedSearches, syncProfiles] = await Promise.all([
    createVersionedStore(raycastStorage, recentTagsSpec).read(),
    createHomeStore(raycastStorage).read(),
    createMediaPresetStore(raycastStorage).read(),
    createSavedSearchStore(raycastStorage).read(),
    createProfileStore(raycastStorage).read(),
  ]);
  const history = includeHistory
    ? {
        journal: await createVersionedStore(raycastStorage, journalSpec).read(),
        runs: await createRunStore(raycastStorage).read(),
      }
    : {};
  return {
    templates,
    scaffolds,
    workflows,
    favoriteFolders: destinations.favorites,
    typeUsage,
    organizeRules,
    mediaPresets,
    savedSearches,
    syncProfiles,
    extras: { recentDestinations: destinations.recents, recentTags, home, ...history },
  };
}

export async function writeAllSettings(parts: BundleParts): Promise<void> {
  await createUserTemplateStore(raycastStorage).write(parts.templates);
  await createScaffoldStore(raycastStorage).write(parts.scaffolds);
  await createWorkflowStore(raycastStorage).write(parts.workflows);
  await createDestinationsStore(raycastStorage).update((d) => ({
    ...d,
    favorites: parts.favoriteFolders,
    recents: parts.extras?.recentDestinations ?? d.recents,
  }));
  const x = parts.extras;
  if (x?.recentTags) await createVersionedStore(raycastStorage, recentTagsSpec).write(x.recentTags);
  if (x?.home) await createHomeStore(raycastStorage).write(x.home);
  if (x?.journal?.length) await createVersionedStore(raycastStorage, journalSpec).write(x.journal);
  if (x?.runs?.length) await createRunStore(raycastStorage).write(x.runs);
  await createTypeUsageStore(raycastStorage).write(parts.typeUsage);
  await createRuleStore(raycastStorage).write(parts.organizeRules);
  if (parts.mediaPresets) await createMediaPresetStore(raycastStorage).write(parts.mediaPresets);
  if (parts.savedSearches) await createSavedSearchStore(raycastStorage).write(parts.savedSearches);
  if (parts.syncProfiles) await createProfileStore(raycastStorage).write(parts.syncProfiles);
}
