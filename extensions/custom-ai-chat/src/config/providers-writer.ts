import { parseDocument } from "yaml";
import { getProvidersPath } from "./providers";
import { prepareConfigTarget, writeConfig } from "./providers-io";

export type {
  AddModelInput,
  AddModelResult,
  DeleteModelResult,
  UpdateModelResult,
  UpdateModelTarget,
} from "./providers-writer-types";

export { deriveProviderIdentity } from "./providers-identity";
export { addModelToProvidersYaml } from "./providers-add";
export { updateModelInProvidersYaml } from "./providers-update";
export { deleteModelFromProvidersYaml } from "./providers-delete";

export async function resetProvidersConfig(filePath: string = getProvidersPath()): Promise<{ path: string }> {
  const { targetPath, raw } = await prepareConfigTarget(filePath, true);
  const document = parseDocument("providers: []\n", { keepSourceTokens: true });
  await writeConfig(document, targetPath, raw);
  return { path: targetPath };
}
