import { Action, ActionPanel, Form, Icon, popToRoot, showToast, Toast } from "@raycast/api";
import { useState } from "react";
import { addLink, currentStyle, refreshMenuBar } from "./lib";

export default function PlayLink() {
  const [error, setError] = useState<string | undefined>();

  async function submit(values: { url: string }) {
    const made = addLink(values.url);
    if (!made.state) {
      setError(made.error);
      return;
    }
    await refreshMenuBar();
    await showToast({ style: Toast.Style.Success, title: "Playing " + currentStyle(made.state).label });
    await popToRoot({ clearSearchBar: true });
  }

  return (
    <Form
      actions={
        <ActionPanel>
          <Action.SubmitForm title="Add and Play" icon={Icon.Link} onSubmit={submit} />
        </ActionPanel>
      }
    >
      <Form.TextField
        id="url"
        title="Link"
        placeholder="SoundCloud or audio URL"
        error={error}
        onChange={() => setError(undefined)}
      />
      <Form.Description text="A SoundCloud track or playlist, internet radio, or an audio file. It is listed under Yours." />
    </Form>
  );
}
