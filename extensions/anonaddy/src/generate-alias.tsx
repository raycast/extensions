import {
  Cache,
  Clipboard,
  PopToRootType,
  Toast,
  captureException,
  closeMainWindow,
  showHUD,
  showToast,
} from "@raycast/api";

import { alias, domains } from "./api";
import * as context from "./context";
import { showAPIErrorToast } from "./error-handler";

import type { Options } from "./api";
import type { LaunchProps } from "@raycast/api";

const cache = new Cache();

async function getOptions(): Promise<Options> {
  if (!cache.get("options")) {
    const response = await domains.options();

    cache.set("options", JSON.stringify(response));

    return response;
  }

  domains.options().then((options) => {
    cache.set("options", JSON.stringify(options));
  });

  return JSON.parse(cache.get("options") ?? "{}");
}

const GenerateAlias = async ({ launchContext: options }: LaunchProps) => {
  const toast = await showToast({
    style: Toast.Style.Animated,
    title: "Generating Alias...",
  });

  try {
    const defaults = await getOptions();

    const response = await alias.create({
      description: await context.get(),
      domain: defaults.defaultAliasDomain,
      format: defaults.defaultAliasFormat,
      ...options,
    });

    if (response.id) {
      toast.style = Toast.Style.Success;
      toast.title = "Alias generated successfully";

      await Clipboard.copy(response.email);
      await closeMainWindow();
      await showHUD("Alias copied to clipboard", { popToRootType: PopToRootType.Immediate });
    } else {
      throw new Error(`Unknown error`);
    }
  } catch (error) {
    captureException(error);

    // The animated toast would otherwise stay on screen next to the failure one
    await toast.hide();
    await showAPIErrorToast(error, "Error generating alias");
  }
};

export default GenerateAlias;
