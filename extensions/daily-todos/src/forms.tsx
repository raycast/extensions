import { Action, ActionPanel, Form, useNavigation } from "@raycast/api";
import { useState } from "react";
import { Todo } from "./todos";

export function AddTodoForm(props: { onSubmit: (title: string, comment: string) => Promise<boolean> }) {
  const { pop } = useNavigation();
  const [error, setError] = useState<string>();

  async function submit(values: { title: string; comment: string }) {
    if (!values.title.trim()) {
      setError("Enter a title");
      return;
    }
    if (await props.onSubmit(values.title, values.comment)) pop();
  }

  return (
    <Form
      navigationTitle="Add Todo"
      actions={
        <ActionPanel>
          <Action.SubmitForm title="Add Todo" onSubmit={submit} />
        </ActionPanel>
      }
    >
      <Form.TextField
        id="title"
        title="Todo"
        placeholder="What needs doing today?"
        error={error}
        onChange={() => setError(undefined)}
      />
      <Form.TextArea id="comment" title="Comment" placeholder="Optional" />
    </Form>
  );
}

export function EditTodoForm(props: { todo: Todo; onSubmit: (title: string) => Promise<boolean> }) {
  const { pop } = useNavigation();
  const [error, setError] = useState<string>();

  async function submit(values: { title: string }) {
    if (!values.title.trim()) {
      setError("Enter a title");
      return;
    }
    if (await props.onSubmit(values.title)) pop();
  }

  return (
    <Form
      navigationTitle="Edit Todo"
      actions={
        <ActionPanel>
          <Action.SubmitForm title="Save Todo" onSubmit={submit} />
        </ActionPanel>
      }
    >
      <Form.TextField
        id="title"
        title="Todo"
        placeholder="What needs doing today?"
        defaultValue={props.todo.title}
        error={error}
        onChange={() => setError(undefined)}
      />
    </Form>
  );
}

export function AddCommentForm(props: { todo: Todo; onSubmit: (text: string) => Promise<boolean> }) {
  const { pop } = useNavigation();
  const [error, setError] = useState<string>();

  async function submit(values: { text: string }) {
    if (!values.text.trim()) {
      setError("Enter a comment");
      return;
    }
    if (await props.onSubmit(values.text)) pop();
  }

  return (
    <Form
      navigationTitle="Add Comment"
      actions={
        <ActionPanel>
          <Action.SubmitForm title="Add Comment" onSubmit={submit} />
        </ActionPanel>
      }
    >
      <Form.Description title="Todo" text={props.todo.title} />
      <Form.TextArea
        id="text"
        title="Comment"
        placeholder="Add a note or an update"
        error={error}
        onChange={() => setError(undefined)}
      />
    </Form>
  );
}
