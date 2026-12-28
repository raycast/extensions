import type { Routine, RoutinesRequest, RoutinesResponse } from "../types";
import { fetchFromHevyAPI } from "./fetch";

export async function getRoutines(request?: RoutinesRequest): Promise<RoutinesResponse> {
  // Set pageSize to 10 (max) if not provided
  const pageSize = request?.pageSize ?? 10;
  const finalPageSize = Math.min(pageSize, 10); // Cap at 10

  const params = new URLSearchParams();
  if (request?.page) {
    params.append("page", request.page.toString());
  }
  params.append("pageSize", finalPageSize.toString());
  if (request?.folder_id) {
    params.append("folder_id", request.folder_id);
  }

  return fetchFromHevyAPI<RoutinesResponse>("/v1/routines", params);
}

export async function getAllRoutines(): Promise<Routine[]> {
  const first = await getRoutines({ page: 1 });
  const routines = new Map(first.routines.map((routine) => [routine.id, routine]));

  for (let page = 2; page <= first.page_count; page++) {
    const result = await getRoutines({ page });
    for (const routine of result.routines) {
      routines.set(routine.id, routine);
    }
  }

  const collator = new Intl.Collator(undefined, { sensitivity: "base", numeric: true });
  return Array.from(routines.values()).sort((a, b) => collator.compare(a.title, b.title));
}
