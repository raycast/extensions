import { Action, Tool } from "@raycast/api";
import { getValidatedExtensionID } from "../lib/gallery";
import { getBuildNamePreference, getLocalExtensions, getVSCodeCLI } from "../lib/vscode";

type Input = {
  /** Exact publisher.extension ID returned by list-installed-extensions. */
  extensionID: string;
};

export const confirmation: Tool.Confirmation<Input> = async ({ extensionID }) => ({
  style: Action.Style.Destructive,
  message: `Uninstall ${getValidatedExtensionID(extensionID)} from ${getBuildNamePreference()}?`,
});

export default async function uninstallExtension({ extensionID }: Input) {
  const id = getValidatedExtensionID(extensionID);
  const editor = getBuildNamePreference();
  const extensions = await getLocalExtensions();
  if (!extensions?.some((extension) => extension.id.toLowerCase() === id.toLowerCase())) {
    throw new Error(`${id} is not installed in ${editor}.`);
  }

  getVSCodeCLI().uninstallExtensionByIDSync(id);
  return { uninstalled: true, id, editor };
}
