import { notifyWidgets } from "./composables/WidgetChanges";
import { recordActivity } from "./composables/ActivityHistory";
import {
  Action,
  ActionPanel,
  Form,
  LaunchProps,
  LocalStorage,
  showHUD,
  showToast,
  Toast,
  useNavigation,
} from "@raycast/api";
import { FormValidation, showFailureToast, useCachedPromise, useForm, usePromise } from "@raycast/utils";
import { useEffect, useRef, useState } from "react";
import { getProject, getProjects, getTimeEntryTasks, getTypesOfWork, project, task } from "./composables/FetchData";
import { fetchWithTimeout } from "./composables/HttpClient";
import { readTaskApiError } from "./composables/TaskApi";
import { convertDurationsToSeconds, validateDuration } from "./composables/ValidateDuration";
import { baseURI, getTokens, onTokenChange } from "./composables/WebClient";

interface FormValues {
  note: string;
  projectId: string;
  taskId: string;
  typeOfWorkId: string;
  date: Date | null;
  startTime?: string;
  duration: string;
  isBillable: boolean;
}

export const logTime = async (token: string, values: FormValues, tasks: task[] | string) => {
  if (!Array.isArray(tasks)) {
    return false;
  }
  const date = values.date ?? new Date();
  const task = tasks.find((value) => value.id === values.taskId);
  const hasProject = values.projectId && values.projectId !== "none";
  if (values.taskId && values.taskId !== "none" && !task) {
    showFailureToast(new Error("The selected task is unavailable. Please select it again."), {
      title: "Couldn't log time",
    });
    return false;
  }
  if (hasProject && task && task.projectId !== values.projectId) {
    showFailureToast(new Error("The selected task does not belong to the selected project."), {
      title: "Couldn't log time",
    });
    return false;
  }
  if (!hasProject && !task) {
    showFailureToast(new Error("Please select a project or a task"), { title: "Couldn't log time" });
    return false;
  }

  try {
    const body = {
      note: values.note,
      timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
      typeOfWorkId: values.typeOfWorkId,
      userId: (await LocalStorage.getItem<string>("userId"))?.valueOf(),
      projectId: hasProject ? values.projectId : task?.projectId,
      taskId: task?.id,
      StartDateLocal: `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`,
      StartTimeLocal: values.startTime
        ? values.startTime.trim().toLowerCase() === "now"
          ? new Date().toLocaleTimeString("de-DE")
          : values.startTime
        : undefined,
      Duration: convertDurationsToSeconds(values.duration),
      isBillable: values.isBillable,
    };

    const response = await fetchWithTimeout(`${baseURI}/timeentries`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify(body),
      redirect: "follow",
    });
    if (!response.ok) {
      const { message } = await readTaskApiError(response);
      // awork can require a project for time tracking ("Prevent tracking time without a project
      // selected" in the workday settings). Regular users then can't book on private tasks.
      const hint = body.projectId
        ? ""
        : " If your workspace requires a project for time tracking, private tasks can't be booked.";
      showFailureToast(new Error(`${message}${hint}`), { title: "Couldn't log time" });
      return false;
    } else {
      await recordActivity(task ? { kind: "task", id: task.id } : { kind: "project", id: values.projectId });
      await notifyWidgets("time");
      await showHUD("Successfully logged time");
      return true;
    }
  } catch (error) {
    showFailureToast(error, { title: "Couldn't log time" });
    console.error(error);
    return false;
  }
};

/**
 * Log Time opened for a task must not silently fall back to a project-only entry
 * while that task is still loading or could not be loaded.
 */
export const getUnresolvedLaunchedTaskError = (
  initialTaskId: string | undefined,
  isResolved: boolean,
  taskId: string | undefined,
) => {
  if (!initialTaskId || initialTaskId === "none" || isResolved) return;
  if (taskId && taskId !== "none") return;
  return "The task couldn't be loaded. Select a task to continue.";
};

export default function Command(props: LaunchProps) {
  const { data: token, revalidate: revalidateToken } = usePromise(getTokens);

  useEffect(() => {
    return onTokenChange(revalidateToken);
  }, [revalidateToken]);
  const { pop } = useNavigation();

  const initialTaskId = props.draftValues?.taskId ?? props.launchContext?.taskId;
  const initialProjectId = props.draftValues?.projectId ?? props.launchContext?.projectId;
  const restoredTask = useRef(false);
  const restoredProject = useRef(false);
  const needsProjectBillableDefault = useRef(
    typeof props.launchContext?.isBillable !== "boolean" && typeof props.draftValues?.isBillable !== "boolean",
  );

  // Request number of a pending billable-default lookup; submission waits for it.
  const billableLookup = useRef<number | undefined>(undefined);
  const [isLoadingBillable, setIsLoadingBillable] = useState(false);
  // Called whenever the billable value is set by the user or by a newer default, so
  // neither a pending lookup nor the pending launch default can overwrite it later.
  const endBillableLookup = () => {
    needsProjectBillableDefault.current = false;
    billableLookup.current = undefined;
    setIsLoadingBillable(false);
  };

  const { handleSubmit, itemProps, setValidationError, setValue, values } = useForm<FormValues>({
    onSubmit: async (values) => {
      if (billableLookup.current || (needsProjectBillableDefault.current && props.launchContext?.projectId)) {
        showFailureToast(new Error("The project's billable default isn't known yet. Wait or set Billable yourself."), {
          title: "Couldn't log time",
        });
        return;
      }
      if (Array.isArray(tasks)) {
        const success = await logTime(token?.accessToken as string, values, tasks);
        if (success) {
          pop();
        }
      } else {
        showToast({
          title: "Failed to log time",
          message: `Expected tasks to be an array, but found ${typeof tasks}`,
          style: Toast.Style.Failure,
        });
      }
    },
    initialValues: {
      date: new Date(),
      isBillable: props.launchContext?.isBillable ?? true,
      ...props.draftValues,
    },
    validation: {
      projectId: (value) => {
        if ((!value || value === "none") && (!values.taskId || values.taskId === "none")) {
          return "Please select a project";
        }
      },
      taskId: (value) => getUnresolvedLaunchedTaskError(initialTaskId, restoredTask.current, value),
      typeOfWorkId: FormValidation.Required,
      date: FormValidation.Required,
      duration: validateDuration,
      startTime: (value) => {
        if (value) {
          if (value.match(/^ *(([0-1]?\d)|(2[0-3])):[0-5]\d *$/)) {
            return;
          } else if (value.match(/^ *now *$/i)) {
            return;
          }
          return "Please use format hh:mm";
        }
      },
    },
  });
  // Sets the billable default of a project, loading it by ID when it is not in the list
  // (e.g. closed projects). A newer default or a manual checkbox edit wins over a pending lookup.
  const billableRequest = useRef(0);
  const applyBillableDefault = (projectId: string | undefined, loadedProjects: project[] | undefined) => {
    const request = ++billableRequest.current;
    endBillableLookup();
    if (!projectId || projectId === "none") return setValue("isBillable", false);

    const loadedProject = loadedProjects?.find((value) => value.id === projectId);
    if (loadedProject) return setValue("isBillable", loadedProject.isBillableByDefault);

    billableLookup.current = request;
    setIsLoadingBillable(true);
    getProject(token?.accessToken as string, projectId)
      .then((value) => {
        if (billableRequest.current === request) setValue("isBillable", value.isBillableByDefault);
      })
      .then(() => {
        if (billableLookup.current === request) endBillableLookup();
      })
      .catch((error) => {
        if (billableRequest.current !== request) return;
        // The lookup stays open, so submission waits for an explicit Billable choice.
        setIsLoadingBillable(false);
        showFailureToast(error, { title: "Couldn't load the billable default. Please set Billable yourself." });
      });
  };

  const { data: projects, isLoading: isLoadingProjects } = useCachedPromise(
    getProjects,
    [token?.accessToken as string, "", 1000],
    {
      execute: !!token?.accessToken && !token.isExpired(),
      onData: (projects) => {
        // Only the first load restores the project, so reloads keep the user's selection.
        if (!restoredProject.current) {
          restoredProject.current = true;
          if (initialProjectId) setValue("projectId", initialProjectId);
        }
        // Launched without a known billable default: take it from the launched project once.
        if (needsProjectBillableDefault.current && props.launchContext?.projectId) {
          needsProjectBillableDefault.current = false;
          applyBillableDefault(props.launchContext.projectId, projects);
        }
      },
    },
  );
  const { data: tasks, isLoading: isLoadingTasks } = useCachedPromise(
    getTimeEntryTasks,
    [token?.accessToken as string, values.projectId === "none" ? undefined : values.projectId, initialTaskId],
    {
      execute: !!token?.accessToken && !token.isExpired(),
      onData: (tasks) => {
        if (
          !restoredTask.current &&
          tasks.some(
            (task) =>
              task.id === initialTaskId &&
              (!values.projectId || values.projectId === "none" || task.projectId === values.projectId),
          )
        ) {
          restoredTask.current = true;
          setValue("taskId", initialTaskId);
          setValidationError("taskId", undefined);
        }
      },
    },
  );
  const { data: typesOfWork, isLoading: isLoadingTypesOfWork } = useCachedPromise(
    getTypesOfWork,
    [token?.accessToken as string],
    {
      execute: !!token?.accessToken && !token.isExpired(),
      onData: () => {
        if (props.launchContext?.typeOfWorkId) {
          setValue("typeOfWorkId", props.launchContext.typeOfWorkId);
        }
        if (props.draftValues?.typeOfWorkId) {
          setValue("typeOfWorkId", props.draftValues.typeOfWorkId);
        }
      },
    },
  );

  return (
    <Form
      enableDrafts={true}
      isLoading={isLoadingTypesOfWork || isLoadingProjects || isLoadingTasks || isLoadingBillable}
      actions={
        <ActionPanel>
          <Action.SubmitForm onSubmit={handleSubmit} />
        </ActionPanel>
      }
    >
      <Form.TextField title={"Note"} {...itemProps.note} placeholder="What did you work on?" />
      <Form.Dropdown
        title={"Project"}
        {...itemProps.projectId}
        onChange={(projectId) => {
          setValidationError("projectId", undefined);
          if (!projectId || projectId === values.projectId) return;

          // Choosing another project than the one the form was opened with abandons the launched task.
          if (values.projectId && projectId !== initialProjectId) {
            restoredTask.current = true;
            setValidationError("taskId", undefined);
          }

          if (values.taskId && values.taskId !== "none") {
            const selectedTask = tasks?.find((task) => task.id === values.taskId);
            if (!selectedTask || (selectedTask.projectId ?? "none") !== projectId) {
              setValue("taskId", "none");
              restoredTask.current = true;
            }
          }
          setValue("projectId", projectId);
          const project = projects?.find((value) => value.id === projectId);
          if (typeof project?.isBillableByDefault === "boolean") {
            billableRequest.current++;
            endBillableLookup();
            setValue("isBillable", project.isBillableByDefault);
          }
        }}
      >
        <Form.Dropdown.Item key={"none"} title={"No project"} value={"none"} />
        {projects &&
          Array.isArray(projects) &&
          projects.map((project) => (
            <Form.Dropdown.Item
              key={project.id}
              title={project.name}
              value={project.id}
              keywords={[project.projectKey ?? ""]}
            />
          ))}
      </Form.Dropdown>
      <Form.Dropdown
        title={"Task"}
        {...itemProps.taskId}
        onChange={(taskId) => {
          if (taskId && Array.isArray(tasks)) {
            setValue("taskId", taskId);
            const task = tasks.find((value) => taskId === value.id);
            if (task) {
              // An explicit choice replaces the task and project the form was opened with.
              restoredTask.current = true;
              restoredProject.current = true;
              setValidationError("taskId", undefined);
              setValue("projectId", task.projectId ?? "none");
              setValidationError("projectId", undefined);
              if (task.typeOfWorkId) {
                setValue("typeOfWorkId", task.typeOfWorkId);
              }
              if (task.project) {
                billableRequest.current++;
                endBillableLookup();
                setValue("isBillable", task.project.isBillableByDefault);
              } else {
                applyBillableDefault(task.projectId, projects);
              }
            }
          }
        }}
      >
        <Form.Dropdown.Item key={"none"} title={"No task"} value={"none"} />
        {tasks &&
          Array.isArray(tasks) &&
          tasks
            .filter(
              (task) =>
                !itemProps.projectId.value ||
                itemProps.projectId.value === "none" ||
                task.projectId === itemProps.projectId.value,
            )
            .map((task) => (
              <Form.Dropdown.Item
                key={task.id}
                title={task.name}
                value={task.id}
                keywords={[task.taskIdentifier ?? ""]}
              />
            ))}
      </Form.Dropdown>
      <Form.Dropdown title={"Type of work"} {...itemProps.typeOfWorkId}>
        {typesOfWork &&
          Array.isArray(typesOfWork) &&
          typesOfWork.map((typeOfWork) => (
            <Form.Dropdown.Item key={typeOfWork.id} title={typeOfWork.name} value={typeOfWork.id} />
          ))}
      </Form.Dropdown>
      <Form.DatePicker title="Date" type={Form.DatePicker.Type.Date} {...itemProps.date} />
      <Form.TextField
        title={"Start time"}
        {...itemProps.startTime}
        info={"Format hh:mm"}
        placeholder={new Date().toLocaleTimeString("de-DE").slice(0, 5)}
      />
      <Form.TextField title={"Duration"} {...itemProps.duration} placeholder="1h 30m" />
      <Form.Checkbox
        {...itemProps.isBillable}
        label={"Billable"}
        onChange={(isBillable) => {
          billableRequest.current++;
          endBillableLookup();
          setValue("isBillable", isBillable);
        }}
      />
    </Form>
  );
}
