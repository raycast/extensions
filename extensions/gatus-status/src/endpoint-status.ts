export interface GatusResult {
  status?: number;
  success: boolean;
}

export interface GatusEndpoint {
  name: string;
  key: string;
  group?: string;
  results?: GatusResult[] | null;
}
export function getStatus(endpoint: GatusEndpoint): "UP" | "DOWN" | "UNKNOWN" {
  const success = endpoint.results?.at(-1)?.success;
  return success === true ? "UP" : success === false ? "DOWN" : "UNKNOWN";
}

const priority = { DOWN: 0, UNKNOWN: 1, UP: 2 };

export function getEndpointRows(endpoints: GatusEndpoint[]) {
  return endpoints
    .map((endpoint) => ({ endpoint, status: getStatus(endpoint) }))
    .sort((a, b) => priority[a.status] - priority[b.status])
    .slice(0, 12);
}
