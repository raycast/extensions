import { Tool } from "@raycast/api";
import { getValidatedExtensionID } from "../lib/gallery";
import { getBuildNamePreference, getVSCodeCLI } from "../lib/vscode";

type Input = {
  /** Exact publisher.extension ID, supplied by the user or returned by search-marketplace. */
  extensionID: string;
};

export const confirmation: Tool.Confirmation<Input> = async ({ extensionID }) => ({
  message: `Install ${getValidatedExtensionID(extensionID)} in ${getBuildNamePreference()}?`,
});

export default async function installExtension({ extensionID }: Input) {
  const id = getValidatedExtensionID(extensionID);
  const editor = getBuildNamePreference();
  getVSCodeCLI().installExtensionByIDSync(id);
  return { installed: true, id, editor };
}
