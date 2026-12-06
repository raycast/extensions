import type { FileFilter } from "../filter/filter";

export interface OrganizeRule {
  id: string;
  name: string;
  filter: FileFilter;
  /** Folder template relative to the organized folder, e.g. "{kind}" or "Screenshots/{yyyy}/{mm}". */
  destination: string;
  /** Which date the {yyyy}/{mm}… tokens use. */
  dateSource: "modified" | "created";
  builtIn?: boolean;
}

export type PlanStatus = "move" | "rename" | "in-place" | "error";

export interface OrganizePlanEntry {
  from: string;
  /** Destination folder (absolute). */
  toDir: string;
  /** Destination folder relative to the organized folder, for display. */
  toRel: string;
  toName: string;
  status: PlanStatus;
  reason?: string;
  size: number;
}
