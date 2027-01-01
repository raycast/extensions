import { OmniFocusTask } from "../types/task";
import { GroupBy } from "../components/task-list";

/** A section of the task list. `key` is unique; titles can repeat (e.g. a project named "Inbox"). */
export type TaskGroup = { key: string; title: string; tasks: OmniFocusTask[] };

export function groupTasks(tasks: OmniFocusTask[], groupBy: GroupBy): TaskGroup[] {
  // Ensure tasks is an array
  const taskArray = Array.isArray(tasks) ? tasks : [];

  if (!taskArray.length || groupBy === "none") {
    return [{ key: "all", title: "All Tasks", tasks: taskArray }];
  }

  switch (groupBy) {
    case "project": {
      const groupedByProject = new Map<string, OmniFocusTask[]>();
      taskArray.forEach((task) => {
        // Tasks without a project are in the inbox. The empty key keeps them apart from a project named "Inbox".
        const projectName = task.projectName || "";
        if (!groupedByProject.has(projectName)) {
          groupedByProject.set(projectName, []);
        }
        const tasks = groupedByProject.get(projectName)!;
        tasks.push(task);
      });
      return Array.from(groupedByProject.entries())
        .sort(([a], [b]) => {
          if (a === "") return 1;
          if (b === "") return -1;
          return a.localeCompare(b);
        })
        .map(([projectName, tasks]) => ({
          key: `project:${projectName}`,
          // The inbox section is "Inbox"; a project that is actually named "Inbox" is labeled so the two differ.
          title: projectName === "" ? "Inbox" : projectName === "Inbox" ? "Inbox (Project)" : projectName,
          tasks,
        }));
    }

    case "tags": {
      const noTags = "No Tags";
      const groupedByTags = new Map<string, OmniFocusTask[]>();

      taskArray.forEach((task) => {
        if (task.tags.length === 0) {
          if (!groupedByTags.has(noTags)) {
            groupedByTags.set(noTags, []);
          }
          const tasks = groupedByTags.get(noTags)!;
          tasks.push(task);
        } else {
          task.tags.forEach((tag) => {
            if (!groupedByTags.has(tag)) {
              groupedByTags.set(tag, []);
            }
            const tasks = groupedByTags.get(tag)!;
            tasks.push(task);
          });
        }
      });
      return Array.from(groupedByTags.entries())
        .sort(([a], [b]) => {
          if (a === noTags) return 1;
          if (b === noTags) return -1;
          return a.localeCompare(b);
        })
        .map(([title, tasks]) => ({
          key: `tag:${title}`,
          title,
          tasks: tasks.sort((a, b) => a.name.localeCompare(b.name)),
        }))
        .filter((group) => group.tasks.length > 0);
    }

    case "priority": {
      const priorityOrder = ["Flagged", "Due", "None"];
      const groupedByPriority = new Map<string, OmniFocusTask[]>();

      // Initialize priority groups
      priorityOrder.forEach((p) => groupedByPriority.set(p, []));

      // Sort tasks into priority groups
      taskArray.forEach((task) => {
        let priority = "None";
        if (task.flagged) {
          priority = "Flagged";
        } else if (task.dueDate) {
          priority = "Due";
        }
        const tasks = groupedByPriority.get(priority)!;
        tasks.push(task);
      });

      // Return only non-empty priority groups in the specified order
      return priorityOrder
        .filter((priority) => groupedByPriority.get(priority)?.length)
        .map((priority) => ({
          key: `priority:${priority}`,
          title: priority,
          tasks: groupedByPriority.get(priority) || [],
        }));
    }

    default:
      return [{ key: "all", title: "All Tasks", tasks: taskArray }];
  }
}
