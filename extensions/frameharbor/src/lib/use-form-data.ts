import { usePromise } from "@raycast/utils";
import type { Cli } from "../cli/client";
import type { DefaultsValues } from "./ingest-form";
import { CUSTOM_LAYOUT } from "./layouts";

export function useFormData(cli: Cli) {
  return usePromise(
    async () => {
      const [config, presets] = await Promise.all([cli.config(), cli.layouts()]);
      return { config, presets };
    },
    [],
    { onError: () => undefined },
  );
}

/** Returns what is wrong with a custom template, or null when the CLI accepts the layout. */
export async function templateProblem(cli: Cli, values: DefaultsValues): Promise<string | null> {
  if (values.layout !== CUSTOM_LAYOUT) return null;
  const template = values.template.trim();
  if (template === "") return "Enter a template or choose a preset";
  const { valid, error } = await cli.checkLayout(template);
  return valid ? null : (error ?? "Not a valid template");
}
