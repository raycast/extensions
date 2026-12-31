const labels = new Map([
  ["needs_approval", "Needs approval"],
  ["needs_input", "Needs input"],
  ["paused", "Paused"],
  ["running", "Running"],
  ["queued", "Queued"],
]);

export function activeRuns(response: { runs?: unknown }) {
  if (!Array.isArray(response.runs)) throw new Error("Missing Ask runs");
  return response.runs.flatMap(run => {
    const status = run?.status;
    const label = labels.get(status);
    if (!label || !run.runId) return [];
    const title = typeof run.title === "string" && run.title.trim() || `Run ${run.runId}`;
    const attention = status !== "running" && status !== "queued";
    return [{ id: String(run.runId), title, label, attention }];
  }).sort((a, b) => Number(b.attention) - Number(a.attention)).slice(0, 12);
}
