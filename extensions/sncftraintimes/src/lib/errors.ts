// Duck-typed on SncfApiError's shape so this file stays runnable by `node --test`
type ApiErrorShape = { status?: number; id?: string };

function shape(e: unknown): ApiErrorShape {
  return typeof e === "object" && e !== null ? (e as ApiErrorShape) : {};
}

export function isInvalidKey(e: unknown): boolean {
  return shape(e).status === 401;
}

// SNCF changed its station ids on 2026-11-24: journeys saved before return unknown_object
export function isOutdatedJourney(e: unknown): boolean {
  return shape(e).status === 404 && shape(e).id === "unknown_object";
}

export function isNoSolution(e: unknown): boolean {
  return shape(e).id === "no_solution";
}
