import { getSelectedText, Form } from "@raycast/api";
import { showFailureToast } from "@raycast/utils";
import { useEffect, useState } from "react";
import { liveTasksEnabled } from "./release";
import { InstallMocha, TaskForm } from "./add-task";

export default function Command() {
  return liveTasksEnabled ? <SelectionForm /> : <InstallMocha />;
}
function SelectionForm() {
  const [selection, setSelection] = useState<string>();
  useEffect(() => {
    getSelectedText()
      .then((text) => {
        if (!text.trim()) throw new Error("Empty selection");
        setSelection(text);
      })
      .catch(() => {
        setSelection("");
        void showFailureToast(new Error("Type or paste your task instead."), {
          title: "No selection available",
        });
      });
  }, []);
  return selection === undefined ? (
    <Form isLoading />
  ) : (
    <TaskForm selection={selection} />
  );
}
