// What this extension reads of Servera's API (GET /api/v1/openapi.json). Statuses are strings here,
// because a newer Servera may send values that this extension does not know.

export interface Environment {
  id: string;
  name: string;
  /** Services that are down. */
  failing: number;
  /** Services that serve although their newest deployment failed. */
  lastFailed: number;
  deploying: number;
  /** The environment of a pull request. */
  preview?: boolean;
}

export interface Project {
  id: string;
  name: string;
  environments: Environment[] | null;
}

export interface ServiceState {
  is: string;
  doing?: string;
  lastFailed?: boolean;
  lastHeld?: boolean;
}

export interface Deployment {
  id: string;
  serviceId: string;
  environmentId: string;
  status: string;
  statusDetail: string;
  createdAt: string;
  image: string;
  source: { message?: string; commit?: string; branch?: string; repo?: string; image?: string };
}

export interface CanvasService {
  service: { id: string; name: string; kind: string; template: string };
  state: ServiceState;
  /** The number of changes that wait for the next deploy. */
  changes: number;
  domains: { hostname: string; status: string }[] | null;
  /** The one that serves, the one on its way and the one that failed last. */
  deployment: Deployment | null;
  next?: Deployment;
  failed?: Deployment;
}

export interface LogLine {
  id: number;
  ts: string;
  level: string;
  message: string;
  replica: string;
}
