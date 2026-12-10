import { type EventKind, digest } from "./config.ts";

export type State =
  | "Queued"
  | "Running"
  | "Succeeded"
  | "Partially Succeeded"
  | "Failed"
  | "Canceled"
  | "Cancellation Requested"
  | "Approval Requested"
  | "Permission Requested"
  | "Intervention Requested"
  | "Not Run"
  | "Unknown";

export const actionStates = new Set<State>([
  "Approval Requested",
  "Permission Requested",
  "Intervention Requested",
  "Cancellation Requested",
]);
export type PipelineKind =
  "Pipeline" | "Run" | "Environment Deployment" | "Classic Release" | "Release Stage" | "Request";
export interface PipelineRow {
  key: string;
  runKey?: string;
  approvedByMe?: boolean;
  pipelineId?: string;
  pipeline: string;
  title: string;
  kind: PipelineKind;
  state: State;
  result?: string;
  date?: string;
  branch?: string;
  user?: string;
  check?: string;
  url: string;
  event?: EventKind;
  finishedAt?: string;
}
export interface PipelineData {
  rows: PipelineRow[];
  activityVersion?: number;
  notes: string[];
  release: "available" | "unavailable";
  environments: "available" | "unavailable";
  approvals: "available" | "unavailable";
}

export const pipelineActivityVersion = 2;

export function activePipeline(row: PipelineRow) {
  return row.kind !== "Pipeline" && (actionStates.has(row.state) || row.state === "Running" || row.state === "Queued");
}

export function matchesPipelineVisibility(row: PipelineRow, includeApproved: boolean) {
  return includeApproved || !row.approvedByMe || actionStates.has(row.state);
}

export function pipelineMenuRows(rows: readonly PipelineRow[], includeApproved = true) {
  const requests = rows.filter((row) => row.kind !== "Pipeline" && actionStates.has(row.state));
  const seen = new Set(requests.map((row) => row.runKey ?? row.key));
  const approved = new Set(rows.filter((row) => row.approvedByMe).map((row) => row.runKey ?? row.key));
  const runs = new Set(
    rows.filter((row) => row.kind === "Run" && activePipeline(row)).map((row) => row.runKey ?? row.key),
  );
  return [
    ...requests,
    ...rows.filter((row) => {
      if (!activePipeline(row) || actionStates.has(row.state)) return false;
      const key = row.runKey ?? row.key;
      if (seen.has(key) || (!includeApproved && approved.has(key))) return false;
      if (row.kind === "Environment Deployment" && runs.has(key)) return false;
      seen.add(key);
      return true;
    }),
  ];
}

const lower = (value?: string) => value?.toLowerCase() ?? "";

const resultStates = new Map<string, State>([
  ["succeeded", "Succeeded"],
  ["succeededwithissues", "Partially Succeeded"],
  ["partiallysucceeded", "Partially Succeeded"],
  ["failed", "Failed"],
  ["cancelled", "Canceled"],
  ["canceled", "Canceled"],
  ["abandoned", "Canceled"],
]);
const statusStates = new Map<string, State>([
  ["cancelling", "Cancellation Requested"],
  ["canceling", "Cancellation Requested"],
  ["notstarted", "Queued"],
  ["postponed", "Queued"],
  ["queued", "Queued"],
  ["scheduled", "Queued"],
  ["inprogress", "Running"],
  ["running", "Running"],
  ["deploying", "Running"],
  ["succeeded", "Succeeded"],
  ["partiallysucceeded", "Partially Succeeded"],
  ["failed", "Failed"],
  ["rejected", "Failed"],
  ["cancelled", "Canceled"],
  ["canceled", "Canceled"],
  ["abandoned", "Canceled"],
  ["undefined", "Not Run"],
  ["notdeployed", "Not Run"],
]);
const stateEvents = new Map<State, EventKind>([
  ["Approval Requested", "approval"],
  ["Permission Requested", "permission"],
  ["Intervention Requested", "intervention"],
  ["Cancellation Requested", "cancellation"],
  ["Partially Succeeded", "failed"],
  ["Failed", "failed"],
  ["Succeeded", "succeeded"],
  ["Canceled", "canceled"],
]);

export function classify(status?: string, result?: string): State {
  return resultStates.get(lower(result)) ?? statusStates.get(lower(status)) ?? "Unknown";
}

export function stateEvent(state: State): EventKind | undefined {
  return stateEvents.get(state);
}

export function requestSignature(row: PipelineRow) {
  return digest(JSON.stringify([row.event, row.key]));
}
