export interface IngestOptions {
  destinations?: string[];
  layout?: string;
  name?: string;
  /** The saved default applies when this is left out. */
  eject?: boolean;
}

// Option values are attached with `=` and positionals follow `--`, so a name,
// template or path that starts with a dash is never read as a flag.

function sharedOptions({ destinations = [], layout, name }: IngestOptions): string[] {
  return [
    ...destinations.map((path) => `--to=${path}`),
    ...(layout ? [`--layout=${layout}`] : []),
    ...(name ? [`--name=${name}`] : []),
  ];
}

export const versionArguments = () => ["version", "--json"];

export const sourcesArguments = () => ["sources", "--json"];

export const scanArguments = (source: string) => ["scan", "--json", "--", source];

export const planArguments = (source: string, options: IngestOptions = {}) => [
  "plan",
  "--json",
  ...sharedOptions(options),
  "--",
  source,
];

export const ingestArguments = (source: string, options: IngestOptions = {}) => [
  "ingest",
  "--json",
  "--detach",
  "--notify",
  ...(options.eject === undefined ? [] : [`--eject=${options.eject}`]),
  ...sharedOptions(options),
  "--",
  source,
];

export const statusArguments = () => ["status", "--json"];

export const cancelArguments = (jobId: string) => ["cancel", "--json", "--", jobId];

export const historyArguments = (limit?: number) => [
  "history",
  "--json",
  ...(limit === undefined ? [] : [`--limit=${limit}`]),
];

export const showArguments = (jobId: string) => ["show", "--json", "--", jobId];

export const verifyArguments = (jobId: string) => ["verify", "--json", "--", jobId];

export const configShowArguments = () => ["config", "show", "--json"];

export const configSetArguments = (key: "destinations" | "layout" | "eject", values: string[]) => [
  "config",
  "set",
  "--json",
  key,
  ...(values.length > 0 ? ["--", ...values] : []),
];

export const layoutsArguments = () => ["layouts", "--json"];

export const layoutCheckArguments = (template: string) => ["layouts", "--json", `--check=${template}`];
