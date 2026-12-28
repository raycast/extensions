import { getSelectedText, Form, showToast, Toast } from "@raycast/api";
import { useEffect, useState } from "react";
import { TaskForm } from "./add-task";

export default function Command() {
  const [selection, setSelection] = useState<string>();
  useEffect(() => {
    getSelectedText()
      .then((text) => {
        if (!text.trim()) throw new Error("Empty selection");
        setSelection(text);
      })
      .catch(() => {
        setSelection("");
        void showToast({
          style: Toast.Style.Failure,
          title: "No selection available",
          message: "Type or paste your task instead.",
        });
      });
  }, []);
  return selection === undefined ? (
    <Form isLoading />
  ) : (
    <TaskForm selection={selection} />
  );
}
