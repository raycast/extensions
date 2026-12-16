export function isCommandTurnedOffError(error: unknown): boolean {
  return error instanceof Error && error.message.startsWith("No enabled command:");
}
