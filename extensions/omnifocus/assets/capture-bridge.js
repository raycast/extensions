// Runs inside Omni Automation. No model-provided code is evaluated.
function omniCapture(req) {
  const key = (obj) => obj.id.primaryKey;
  const ms = (date) => (date ? date.getTime() : null);
  const usableProject = (p) => p && p.status === Project.Status.Active;
  const usableTag = (t) => t && t.status === Tag.Status.Active;
  function entry(item, parent) {
    const path = [item.name];
    for (let i = 0; parent && i < 32; i++, parent = parent.parent) path.unshift(parent.name);
    return { id: key(item), name: path.join(" › ") };
  }
  function planned(task) {
    try {
      return ms(task.plannedDate);
    } catch {
      return null;
    }
  }
  if (req.action === "snapshot") {
    const projects = flattenedProjects.filter(usableProject).map((p) => entry(p, p.parentFolder));
    const tags = flattenedTags.filter(usableTag).map((t) => entry(t, t.parent));
    const existing = req.duplicates
      ? flattenedTasks
          .filter(
            (t) =>
              !t.project &&
              !t.completed &&
              t.taskStatus !== Task.Status.Dropped &&
              t.taskStatus !== Task.Status.Completed &&
              !t.effectiveDropDate,
          )
          .map((t) => ({
            title: t.name,
            due: ms(t.effectiveDueDate),
            planned: planned(t),
          }))
      : [];
    return { projects, tags, existing };
  }
  if (req.action !== "create" || !Array.isArray(req.tasks) || !req.tasks.length) throw Error("Unsupported request");
  // Resolve the entire batch again before the first write. IDs are local, not supplied by the model.
  const jobs = [];
  for (const d of req.tasks) {
    const project = d.project ? Project.byIdentifier(d.project) : null;
    const tags = d.tags.map((id) => Tag.byIdentifier(id));
    if ((d.project && !usableProject(project)) || tags.some((t) => !usableTag(t))) return { error: "catalog" };
    if (!d.title.trim() || (d.remind && "offset" in d.remind && !d.due)) return { error: "fields" };
    jobs.push({ d, project, tags });
  }
  const created = [];
  for (const { d, project, tags } of jobs) {
    let task = null;
    let field = "create";
    try {
      task = project ? new Task(d.title, project) : new Task(d.title);
      created.push(key(task));
      field = "note";
      task.note = d.note;
      field = "dates";
      if (d.defer != null) task.deferDate = new Date(d.defer);
      if (d.due != null) task.dueDate = new Date(d.due);
      if (d.planned != null) task.plannedDate = new Date(d.planned);
      field = "tags";
      task.flagged = d.flagged;
      for (const tag of tags) task.addTag(tag);
      field = "reminder";
      if (d.remind) {
        const relative = "offset" in d.remind;
        const n = task.addNotification(relative ? d.remind.offset : new Date(d.remind.absolute));
        if (relative && n.relativeFireOffset !== d.remind.offset) throw Error("Offset");
        if (!relative && ms(n.absoluteFireDate) !== d.remind.absolute) throw Error("Time");
      }
      field = "verify";
      const saved = Task.byIdentifier(key(task));
      const comparable = (s) => s.replace(/\r\n?/g, "\n").normalize();
      if (
        !saved ||
        comparable(saved.name) !== comparable(d.title) ||
        comparable(saved.note) !== comparable(d.note) ||
        (d.due != null && ms(saved.dueDate) !== d.due) ||
        (d.planned != null && ms(saved.plannedDate) !== d.planned) ||
        (d.defer != null && ms(saved.deferDate) !== d.defer) ||
        (project && (!saved.containingProject || key(saved.containingProject) !== d.project)) ||
        d.tags.some((id) => !saved.tags.some((tag) => key(tag) === id)) ||
        saved.flagged !== d.flagged
      )
        throw Error("Mismatch");
    } catch {
      return { created, issue: field, partial: !!task };
    }
  }
  return { created };
}
