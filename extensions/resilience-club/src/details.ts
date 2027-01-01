export function getDetailMarkdown(item: {
  name: string;
  notes: string;
  notesActive: boolean;
  steps: ItemStep[];
  stepsActive: boolean;
}) {
  const steps = item.stepsActive ? [...item.steps].sort((left, right) => left.order - right.order) : [];
  const notes = item.notesActive ? item.notes.trim() : "";

  return [
    `## ${item.name}`,
    ...(notes ? [notes] : []),
    ...(steps.length ? [steps.map((step) => `${step.completed ? "☑" : "☐"} ${step.name}`).join("  \n")] : []),
    ...(!notes && !steps.length ? ["_No notes or steps._"] : []),
  ].join("\n\n");
}
