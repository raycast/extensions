import type { Memberships } from "../azure/identity.ts";
import type { Review } from "../azure/reviews.ts";
import type { EventKind } from "../config.ts";
import type { PipelineData } from "../pipeline-state.ts";

export interface Snapshot extends PipelineData {
  updated: number;
  reviews: Review[];
  newReviewKeys?: string[];
  newReviewExpires?: Record<string, number>;
  projectUrl: string;
  approvalQueueVersion?: number;
}

export interface Event {
  fingerprint: string;
  kind: EventKind;
  detail?: string;
  source?: "approvals" | "release";
  finishedAt?: string;
}

export interface Result {
  snapshot?: Snapshot;
  problem?: string;
  events?: Event[];
}

export interface Stored {
  snapshot: Snapshot;
  releaseProbe: number;
  includesApprovedReviews?: true;
  refreshStarted?: number;
}

export interface GroupCache {
  expires: number;
  value: Memberships;
}
