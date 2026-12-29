import { Action, ActionPanel, Form, showHUD, showToast, Toast, PopToRootType, getPreferenceValues } from "@raycast/api";
import { useEffect, useState } from "react";
import {
  appendContentToFile,
  getTodayJournalPath,
  getWorkflowStyle,
  showGraphPathInvalidToast,
  validateUserConfigGraphPath,
} from "./utils";

interface TaskForm {
  when: string;
  task: string;
  scope: string;
}

interface Option {
  title: string;
  value: string;
}

const useWorkflowStyle = (): [Option[], boolean] => {
  const [whenOptions, setWhenOptions] = useState<Option[]>([]);
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    const fetchWorkflowStyle = async () => {
      const style = await getWorkflowStyle();
      if (style == "todo") {
        setWhenOptions([
          { title: "Todo", value: "TODO" },
          { title: "Doing", value: "DOING" },
        ]);
      } else {
        setWhenOptions([
          { title: "Now", value: "NOW" },
          { title: "Later", value: "LATER" },
        ]);
      }
      setIsLoading(false);
    };

    fetchWorkflowStyle();
  }, []);

  return [whenOptions, isLoading];
};

function getScopes(): string[] {
  const scopesRaw: string = getPreferenceValues().taskScopes;
  if (scopesRaw) {
    return scopesRaw.split(",");
  }

  return [];
}

export default function Task() {
  const [whenOptions, isLoading] = useWorkflowStyle();

  const scopes = getScopes();

  async function handleSubmit(values: TaskForm): Promise<boolean> {
    if (!values.task) {
      showToast({
        style: Toast.Style.Failure,
        title: "🐝 Type something to get started",
      });
      return false;
    }

    let content = `${values.when} ${values.task}`;
    if (values.scope) {
      content += ` #${values.scope}`;
    }

    try {
      await validateUserConfigGraphPath();
    } catch {
      showGraphPathInvalidToast();
      return false;
    }

    try {
      await showToast({ style: Toast.Style.Animated, title: "Adding task" });
      await appendContentToFile(content, await getTodayJournalPath());
    } catch (error) {
      await showToast({ style: Toast.Style.Failure, title: "Failed to save task", message: String(error) });
      return false;
    }

    await showHUD("✅ Task added", { popToRootType: PopToRootType.Immediate });
    return true;
  }

  return (
    <Form
      isLoading={isLoading}
      actions={
        <ActionPanel>
          <Action.SubmitForm title="Add task" onSubmit={handleSubmit} />
        </ActionPanel>
      }
    >
      <Form.TextField id="task" title="Task" placeholder="Enter your task" />
      <Form.Dropdown id="when" title="When">
        {whenOptions.map((whenOption: Option) => {
          return <Form.Dropdown.Item value={whenOption.value} title={whenOption.title} key={whenOption.value} />;
        })}
      </Form.Dropdown>
      {scopes.length && (
        <Form.Dropdown id="scope" title="Scope">
          {scopes.map((scope) => {
            return <Form.Dropdown.Item value={scope} title={scope} key={scope} />;
          })}
        </Form.Dropdown>
      )}
    </Form>
  );
}
