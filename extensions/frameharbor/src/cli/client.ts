import * as args from "./arguments";
import type { IngestOptions } from "./arguments";
import { object } from "./decode";
import * as documents from "./documents";
import type { Config, VerifyResult } from "./documents";
import { CliError } from "./errors";
import { runJson, streamJson } from "./run";

export type Cli = ReturnType<typeof createCli>;

export function createCli(binary: string) {
  return {
    sources: async (signal?: AbortSignal) =>
      (await runJson(binary, args.sourcesArguments(), documents.sourcesDocument, signal)).sources,

    scan: (source: string, signal?: AbortSignal) =>
      runJson(binary, args.scanArguments(source), documents.scanDocument, signal),

    plan: (source: string, options?: IngestOptions, signal?: AbortSignal) =>
      runJson(binary, args.planArguments(source, options), documents.planDocument, signal),

    startIngest: async (source: string, options?: IngestOptions) =>
      (await runJson(binary, args.ingestArguments(source, options), documents.startedJobDocument)).job_id,

    jobs: async (signal?: AbortSignal) =>
      (await runJson(binary, args.statusArguments(), documents.statusDocument, signal)).jobs,

    cancel: async (jobId: string) => {
      await runJson(binary, args.cancelArguments(jobId), object({}));
    },

    history: async (limit?: number, signal?: AbortSignal) =>
      (await runJson(binary, args.historyArguments(limit), documents.historyDocument, signal)).reports,

    report: (jobId: string) => runJson(binary, args.showArguments(jobId), documents.reportDocument),

    verify: async (jobId: string, onProgress: (fraction: number) => void, signal?: AbortSignal) => {
      let result: VerifyResult | null = null;
      await streamJson(
        binary,
        args.verifyArguments(jobId),
        documents.verifyEvent,
        (event) => {
          if (event.event === "progress") onProgress(event.fraction);
          if (event.event === "finished") result = event.result;
        },
        signal,
      );
      if (!result) throw new CliError("bad_output", "Verification stopped before it finished.");
      return result as VerifyResult;
    },

    config: () => runJson(binary, args.configShowArguments(), documents.configDocument),

    saveConfig: async (config: Config) => {
      const set = (key: keyof Config, values: string[]) =>
        runJson(binary, args.configSetArguments(key, values), object({}));
      await set("destinations", config.destinations);
      await set("layout", [config.layout]);
      await set("eject", [String(config.eject)]);
    },

    layouts: async () => (await runJson(binary, args.layoutsArguments(), documents.layoutsDocument)).layouts,

    checkLayout: (template: string, signal?: AbortSignal) =>
      runJson(binary, args.layoutCheckArguments(template), documents.layoutCheckDocument, signal),
  };
}
