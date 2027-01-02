import type { IngestOptions } from "../cli/arguments";
import type { Config, Layout } from "../cli/documents";
import { CUSTOM_LAYOUT, findPreset } from "./layouts";

export interface DefaultsValues {
  destination: string[];
  backups: string[];
  layout: string;
  template: string;
  eject: boolean;
}

export interface IngestValues extends DefaultsValues {
  source: string[];
  name: string;
  remember: boolean;
}

export function defaultsToValues(config: Config, presets: Layout[]): DefaultsValues {
  const [destination, ...backups] = config.destinations;
  const preset = findPreset(config.layout, presets);
  return {
    destination: destination ? [destination] : [],
    backups,
    layout: preset?.id ?? CUSTOM_LAYOUT,
    template: preset ? "" : config.layout,
    eject: config.eject,
  };
}

export function valuesToDefaults(values: DefaultsValues): Config {
  return {
    destinations: [...values.destination, ...values.backups],
    layout: values.layout === CUSTOM_LAYOUT ? values.template.trim() : values.layout,
    eject: values.eject,
  };
}

export function valuesToOptions(values: IngestValues): IngestOptions {
  return { ...valuesToDefaults(values), name: values.name.trim() };
}
