import { Action, ActionPanel, Form, Icon, useNavigation } from "@raycast/api";
import { useState } from "react";
import { useLanguage } from "./language";
import { Language, languages, Request } from "./runner";
import { ResultView, useRunner } from "./shared";

export default function RunSnippet({
  initialLanguage,
  initialCode = "",
}: {
  initialLanguage?: Language;
  initialCode?: string;
}) {
  const { push } = useNavigation();
  const [language, choose] = useLanguage("snippet", initialLanguage);
  const [expression, setExpression] = useState(Boolean(initialCode));
  const [error, setError] = useState<string>();
  const { busy, run, cancel } = useRunner();
  async function submit(values: { code: string; language: Language }) {
    if (!values.code.trim()) {
      setError("Enter some code to run.");
      return;
    }
    const request: Request = {
      language: values.language,
      code: values.code,
      mode: expression ? "expression" : "snippet",
    };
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
            <Action.SubmitForm
              title={expression ? "Evaluate Code" : "Run Snippet"}
              icon={Icon.Play}
              onSubmit={submit}
            />
          )}
        </ActionPanel>
      }
    >
      <Form.Dropdown
        id="language"
        title="Language"
        value={language}
        storeValue={false}
        onChange={(value) => {
          cancel();
          choose(value);
        }}
      >
        {Object.entries(languages).map(([value, title]) => (
          <Form.Dropdown.Item key={value} value={value} title={title} icon={`${value}.png`} />
        ))}
      </Form.Dropdown>
      <Form.TextArea
        id="code"
        title="Code"
        autoFocus
        defaultValue={initialCode}
        error={error}
        onBlur={({ target }) => setError(target.value?.trim() ? undefined : "Enter some code to run.")}
        onChange={() => {
          cancel();
          setError(undefined);
        }}
        placeholder={
          expression
            ? "6 * 7"
            : language === "go"
              ? "fmt.Println(6 * 7)"
              : language === "python"
                ? "print(6 * 7)"
                : "console.log(6 * 7)"
        }
      />
      <Form.Checkbox
        id="expression"
        label="Evaluate as an expression"
        value={expression}
        onChange={(value) => {
          cancel();
          setExpression(value);
        }}
      />
      <Form.Description
        text={
          expression
            ? "The result is shown automatically. Turn this off for programs that print output. Only run trusted code."
            : language === "go"
              ? "Enter a function body with fmt available, or a complete package main. Only run trusted code."
              : "Print the values you want to see. Code runs locally with your permissions. Only run trusted code."
        }
      />
    </Form>
  );
}
