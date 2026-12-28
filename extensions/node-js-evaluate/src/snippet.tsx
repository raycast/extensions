import { Action, ActionPanel, Form, Icon, useNavigation } from "@raycast/api";
import { useState } from "react";
import { Language, languages, Request } from "./runner";
import { ResultView, useRunner } from "./shared";

export default function RunSnippet({
  initialLanguage = "javascript",
  initialCode = "",
}: {
  initialLanguage?: Language;
  initialCode?: string;
}) {
  const { push } = useNavigation();
  const [language, setLanguage] = useState(initialLanguage);
  const [error, setError] = useState<string>();
  const { busy, run, cancel } = useRunner();
  async function submit(values: { code: string; language: Language }) {
    if (!values.code.trim()) {
      setError("Enter some code to run.");
      return;
    }
    const request: Request = { ...values, mode: "snippet" };
    const result = await run(request);
    if (result) push(<ResultView request={request} result={result} />);
  }
  return (
    <Form
      isLoading={busy}
      actions={
        <ActionPanel>
          {busy ? (
            <Action title="Cancel Run" icon={Icon.Stop} onAction={cancel} />
          ) : (
            <Action.SubmitForm title="Run Snippet" icon={Icon.Play} onSubmit={submit} />
          )}
        </ActionPanel>
      }
    >
      <Form.Dropdown
        id="language"
        title="Language"
        value={language}
        onChange={(value) => {
          cancel();
          setLanguage(value as Language);
        }}
      >
        {Object.entries(languages).map(([value, title]) => (
          <Form.Dropdown.Item key={value} value={value} title={title} />
        ))}
      </Form.Dropdown>
      <Form.TextArea
        id="code"
        title="Code"
        autoFocus
        defaultValue={initialCode}
        error={error}
        onChange={() => {
          cancel();
          setError(undefined);
        }}
        placeholder={
          language === "go" ? "fmt.Println(6 * 7)" : language === "python" ? "print(6 * 7)" : "console.log(6 * 7)"
        }
      />
      <Form.Description
        text={
          language === "go"
            ? "Enter a function body with fmt available, or a complete package main. Only run trusted code."
            : "Print the values you want to see. Code runs locally with your permissions. Only run trusted code."
        }
      />
    </Form>
  );
}
