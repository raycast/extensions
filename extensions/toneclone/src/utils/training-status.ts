/**
 * The backend serializes Persona.TrainingStatus as UNTRAINED, PENDING,
 * TRAINING, READY or ERROR (backend/pkg/types/persona.go). READY is the only
 * value that means training has finished. Personas created before
 * TrainingStatus existed return it empty; the backend then derives readiness
 * from the top-level status (backend/pkg/training/jobs.go), so do the same.
 */
export function isPersonaTrained(persona: { trainingStatus?: string; status?: string }): boolean {
  if (persona.trainingStatus) {
    return persona.trainingStatus === "READY";
  }
  return persona.status === "READY";
}
