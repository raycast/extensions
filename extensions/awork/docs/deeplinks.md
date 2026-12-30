# awork for Raycast · Deeplinks

Use these URLs in a shortcut, a Stream Deck button, or another app to open an awork command in Raycast.
The extension must be installed and the command enabled. Raycast asks for confirmation when you follow a
deeplink. **Log Time** and **Create Task** open forms for review. You still submit the form yourself.

## Command links

All eight links work without parameters. The command names are case-sensitive and match the
[extension manifest](../package.json). To copy a link from Raycast, select the command and use **Copy Deeplink**.

| Command | URL | Optional fields |
| --- | --- | --- |
| Search Projects | `raycast://extensions/hypercode/awork/projects` | — |
| Search Tasks | `raycast://extensions/hypercode/awork/tasks` | `context.projectId` |
| New Tasks | `raycast://extensions/hypercode/awork/newTasks` | — |
| My Tasks | `raycast://extensions/hypercode/awork/myTasks` | — |
| Private Tasks | `raycast://extensions/hypercode/awork/privateTasks` | — |
| Log Time | `raycast://extensions/hypercode/awork/logTime` | `context.projectId`, `context.taskId`, `context.typeOfWorkId`, `context.isBillable` |
| Create Task | `raycast://extensions/hypercode/awork/createTask` | `context.projectId`, `context.parentTaskId` |
| New AI Thread | `raycast://extensions/hypercode/awork/newAiThread` | `arguments.prompt` |

**New Tasks**, **My Tasks**, and **Private Tasks** open the same lists as the Task Count widget.
New Tasks includes assignments from today and the previous six local calendar days. My Tasks includes all open assignments, including new ones.
Both exclude closed projects. Private Tasks shows your open private tasks.

## URL parameters

Append `?` before the first parameter and `&` between parameters. In the table above, `context.taskId`
means a field inside the JSON object passed to `context`. Encode the entire JSON object once.

| Raycast parameter | Format | Purpose |
| --- | --- | --- |
| `context` | URL-encoded JSON object | Supplies the initial selection for Search Tasks, Log Time, or Create Task. |
| `arguments` | URL-encoded JSON object | Supplies the optional prompt for New AI Thread. |
| `fallbackText` | URL-encoded text | Raycast can prefill a search bar or first text input. The extension does not map this to a specific field. |
| `launchType` | `userInitiated` or `background` | Requests an interactive or background launch. Use an interactive launch for lists and forms. |

See the [Raycast deeplink reference](https://developers.raycast.com/information/lifecycle/deeplinks) for
the platform parameters. The examples below use placeholders such as `PROJECT_ID`. Replace each with the
corresponding awork UUID. A display key such as `ABC-123` is different from the task UUID.

## Examples

### Search Tasks

Pass `projectId` (string) to [Search Tasks](../src/tasks.tsx) to select a project. Omit it to start with **All**.
For a named task view, use its dedicated command link above.

```text
raycast://extensions/hypercode/awork/tasks?context=%7B%22projectId%22%3A%22PROJECT_ID%22%7D
```

### Log Time

[Log Time](../src/logTime.tsx) reads four optional fields from `context`.

| Field | JSON type | Effect |
| --- | --- | --- |
| `projectId` | string | Selects the project. |
| `taskId` | string | Selects the task. If you also supply a project, the task must belong to it. |
| `typeOfWorkId` | string | Selects the type of work. |
| `isBillable` | boolean | Sets the Billable checkbox. Use `true` or `false` without quotes. Omit it to use the supplied project's default. |

To open a task directly, supply just its ID. For a private task, omit `projectId` and set `isBillable` to
`false`. Workspace settings may require a project for time tracking.

```text
raycast://extensions/hypercode/awork/logTime?context=%7B%22taskId%22%3A%22TASK_ID%22%7D
```

For a non-billable project task with a specific type of work, the decoded context looks like this.

```json
{
  "projectId": "PROJECT_ID",
  "taskId": "TASK_ID",
  "typeOfWorkId": "WORK_TYPE_ID",
  "isBillable": false
}
```

```text
raycast://extensions/hypercode/awork/logTime?context=%7B%22projectId%22%3A%22PROJECT_ID%22%2C%22taskId%22%3A%22TASK_ID%22%2C%22typeOfWorkId%22%3A%22WORK_TYPE_ID%22%2C%22isBillable%22%3Afalse%7D
```

### Create Task

Pass `projectId` (string) to [Create Task](../src/createTask.tsx) to preselect a project.
A fresh form without a project starts in private-task mode.

```text
raycast://extensions/hypercode/awork/createTask?context=%7B%22projectId%22%3A%22PROJECT_ID%22%7D
```

To create a subtask, also pass `parentTaskId` (string). The parent must be a selectable top-level task
in that project. If the form cannot find a valid parent, it leaves the parent field empty.

```text
raycast://extensions/hypercode/awork/createTask?context=%7B%22projectId%22%3A%22PROJECT_ID%22%2C%22parentTaskId%22%3A%22PARENT_TASK_ID%22%7D
```

### New AI Thread

[New AI Thread](../src/newAiThread.ts) opens awork AI in the browser. Pass an optional `prompt` (string)
in `arguments` to prefill the message for review. This example uses “Was steht heute an?”.

```text
raycast://extensions/hypercode/awork/newAiThread?arguments=%7B%22prompt%22%3A%22Was%20steht%20heute%20an%3F%22%7D
```

## Generate a link in JavaScript

When building links dynamically, serialize the fields before encoding them. This preserves JSON booleans
and keeps spaces, ampersands, and non-ASCII characters inside the correct value.

```js
function aworkLink(command, fields) {
  const base = `raycast://extensions/hypercode/awork/${command}`;
  if (!fields) return base;
  const parameter = command === "newAiThread" ? "arguments" : "context";
  return `${base}?${parameter}=${encodeURIComponent(JSON.stringify(fields))}`;
}

aworkLink("myTasks");
aworkLink("logTime", { taskId: "TASK_ID", isBillable: false });
aworkLink("newAiThread", { prompt: "Was steht heute an?" });
```

## Potential extensions

The following fields are ideas for future integrations. The current commands do **not** read them as
named deeplink parameters. A field available in a form or a saved draft does not automatically accept URL input.

| Command | Potential fields |
| --- | --- |
| Search Projects | `searchText` |
| Search Tasks | `searchText`, `taskId` |
| Log Time | `duration`, `date`, `startTime`, `description` (the form currently calls this `note`) |
| Create Task | `name`, `description`, `dueOn`, `startOn`, `taskListId`, `assigneeIds`, `taskStatusId`, `typeOfWorkId`, `isPrio`, `plannedDuration` |
