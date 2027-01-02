import {
  Action,
  ActionPanel,
  Form,
  showToast,
  Toast,
  useNavigation,
} from "@raycast/api";
import { useState } from "react";
import { createBoard, updateBoard } from "../api/boards";
import { Board } from "../api/types";

interface BoardFormProps {
  board?: Board;
  onSuccess: () => void;
}

export function BoardForm({ board, onSuccess }: BoardFormProps) {
  const { pop } = useNavigation();
  const [title, setTitle] = useState(board?.title ?? "");
  const [description, setDescription] = useState(board?.description ?? "");
  const [type, setType] = useState<"to-do" | "roadmap">(
    board?.type === "roadmap" ? "roadmap" : "to-do",
  );
  const [isLoading, setIsLoading] = useState(false);

  async function handleSubmit() {
    if (!title.trim()) {
      await showToast({
        style: Toast.Style.Failure,
        title: "Board title is required",
      });
      return;
    }

    setIsLoading(true);
    try {
      if (board) {
        await updateBoard(board.id, {
          title: title.trim(),
          description: description.trim(),
        });
        await showToast({
          style: Toast.Style.Success,
          title: "Board updated",
        });
      } else {
        await createBoard({
          title: title.trim(),
          description: description.trim(),
          type,
        });
        await showToast({
          style: Toast.Style.Success,
          title: "Board created",
        });
      }
      onSuccess();
      pop();
    } catch (error) {
      await showToast({
        style: Toast.Style.Failure,
        title: board ? "Failed to update board" : "Failed to create board",
        message: error instanceof Error ? error.message : String(error),
      });
    } finally {
      setIsLoading(false);
    }
  }

  return (
    <Form
      isLoading={isLoading}
      navigationTitle={board ? `Edit: ${board.title}` : "Create Board"}
      actions={
        <ActionPanel>
          <Action.SubmitForm
            title={board ? "Update Board" : "Create Board"}
            onSubmit={handleSubmit}
          />
        </ActionPanel>
      }
    >
      <Form.TextField
        id="title"
        title="Title"
        placeholder="e.g., Q4 Product Launch"
        value={title}
        onChange={setTitle}
      />
      <Form.TextArea
        id="description"
        title="Description"
        placeholder="Optional board description"
        value={description}
        onChange={setDescription}
      />
      {!board && (
        <Form.Dropdown
          id="type"
          title="Board Type"
          value={type}
          onChange={(val) => setType(val as "to-do" | "roadmap")}
        >
          <Form.Dropdown.Item value="to-do" title="To-Do Board" />
          <Form.Dropdown.Item value="roadmap" title="Roadmap Board" />
        </Form.Dropdown>
      )}
    </Form>
  );
}
