import { array, boolean, DecodeError, Decoded, nullable, number, object, oneOf, string, timestamp } from "./decode";

const count = object({ files: number, bytes: number });

const kind = oneOf("photo", "raw", "video", "audio", "sidecar", "other");

const outcome = oneOf("verified", "incomplete", "cancelled", "failed");

const source = object({
  path: string,
  name: string,
  is_card: boolean,
  is_volume: boolean,
  camera: nullable(string),
  filesystem: nullable(string),
  total_bytes: nullable(number),
  free_bytes: nullable(number),
  read_only: boolean,
  // Only `sources` fills this in.
  last_ingest: nullable(object({ job_id: string, finished_at: timestamp, outcome })),
});

const problem = object({ code: string, message: string, destination: nullable(string) });

export const versionDocument = object({ version: string, contract: number });

export const sourcesDocument = object({ sources: array(source) });

export const scanDocument = object({
  source,
  files: number,
  bytes: number,
  kinds: array(object({ kind, files: number, bytes: number, extensions: array(string) })),
  captured: nullable(object({ from: timestamp, to: timestamp })),
  ignored: number,
  skipped: array(object({ path: string, reason: string })),
});

export const planDocument = object({
  source,
  layout: string,
  name: nullable(string),
  files: number,
  bytes: number,
  destinations: array(
    object({
      path: string,
      free_bytes: nullable(number),
      copy: count,
      existing: count,
      enough_space: boolean,
    }),
  ),
  folders: array(object({ path: string, files: number, bytes: number })),
  problems: array(problem),
  ready: boolean,
});

export const startedJobDocument = object({ job_id: string });

export const statusDocument = object({
  jobs: array(
    object({
      job_id: string,
      started_at: timestamp,
      source,
      destinations: array(string),
      progress: object({
        phase: oneOf("copying", "verifying", "finishing"),
        fraction: number,
        files_done: number,
        files_total: number,
        bytes_copied: number,
        bytes_verified: number,
        bytes_total: number,
        bytes_per_sec: nullable(number),
        eta_secs: nullable(number),
        current: nullable(string),
      }),
    }),
  ),
});

const summaryFields = {
  job_id: string,
  started_at: timestamp,
  finished_at: timestamp,
  duration_secs: number,
  outcome,
  error: nullable(string),
  source,
  destinations: array(object({ path: string, verified: count, existing: count, failed: count })),
  layout: string,
  name: nullable(string),
  totals: object({ files: number, bytes: number, verified: number, existing: number, failed: number }),
  bytes_per_sec: nullable(number),
  ejected: boolean,
  added_files: nullable(number),
};

export const historyDocument = object({ reports: array(object(summaryFields)) });

export const reportDocument = object({
  ...summaryFields,
  files: array(
    object({
      path: string,
      bytes: number,
      kind,
      captured: nullable(timestamp),
      hash: nullable(string),
      copies: array(
        object({
          destination: number,
          to: string,
          status: oneOf("verified", "existing", "failed"),
          error: nullable(string),
        }),
      ),
    }),
  ),
});

export const layoutsDocument = object({
  layouts: array(object({ id: string, name: string, template: string, example: string })),
  tokens: array(object({ token: string, description: string })),
});

export const layoutCheckDocument = object({
  template: string,
  valid: boolean,
  example: nullable(string),
  error: nullable(string),
});

export const configDocument = object({ destinations: array(string), layout: string, eject: boolean });

export const errorDocument = object({
  error: object({ code: string, message: string, problems: nullable(array(problem)) }),
});

const copyLocation = object({ destination: string, path: string });

const verifyProgress = object({ fraction: number, files_done: number, files_total: number });

const verifyFinished = object({
  result: object({
    checked: number,
    ok: number,
    missing: array(copyLocation),
    mismatched: array(copyLocation),
    unreachable: array(string),
  }),
});

const eventName = object({ event: string });

export type VerifyEvent =
  | ({ event: "progress" } & Decoded<typeof verifyProgress>)
  | ({ event: "finished" } & Decoded<typeof verifyFinished>)
  | { event: "other" };

export function verifyEvent(value: unknown, at: string): VerifyEvent {
  const { event } = eventName(value, at);
  if (event === "progress") return { event, ...verifyProgress(value, at) };
  if (event === "finished") return { event, ...verifyFinished(value, at) };
  if (event === "") throw new DecodeError(at, "a named event");
  return { event: "other" };
}

export type Kind = Decoded<typeof kind>;
export type Source = Decoded<typeof source>;
export type Problem = Decoded<typeof problem>;
export type Scan = Decoded<typeof scanDocument>;
export type Plan = Decoded<typeof planDocument>;
export type Job = Decoded<typeof statusDocument>["jobs"][number];
export type ReportSummary = Decoded<typeof historyDocument>["reports"][number];
export type Outcome = ReportSummary["outcome"];
export type Report = Decoded<typeof reportDocument>;
export type ReportFile = Report["files"][number];
export type Layout = Decoded<typeof layoutsDocument>["layouts"][number];
export type LayoutCheck = Decoded<typeof layoutCheckDocument>;
export type Config = Decoded<typeof configDocument>;
export type VerifyResult = Decoded<typeof verifyFinished>["result"];
