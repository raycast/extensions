import { Action, ActionPanel, Form, Icon, useNavigation } from "@raycast/api";
import { showFailureToast } from "@raycast/utils";
import { useEffect, useRef, useState } from "react";
import { AnswerView, KeyView } from "./answer-view";
import { ask, messageOf } from "./ask";
import { KeyNeeded, TOOLS, type Tool } from "./client";
import { answerText } from "./core";
import { type Question, collect, questionsFor, settle } from "./questions";

interface ItemProps {
  question: Question;
  values: Form.Values;
  error?: string;
  onChange: (value: unknown) => void;
}

function Item({ question, values, ...state }: ItemProps) {
  const { id, title, info, placeholder, choices, many, date, long } = question;
  const props = { id, title, info, value: values[id], ...state };
  const offered = choices?.(values) ?? [];
  if (many) {
    return (
      <Form.TagPicker {...props}>
        {offered.map(([value, label]) => (
          <Form.TagPicker.Item key={value} value={value} title={label} />
        ))}
      </Form.TagPicker>
    );
  }
  if (choices) {
    return (
      <Form.Dropdown {...props}>
        {offered.map(([value, label]) => (
          <Form.Dropdown.Item key={value} value={value} title={label} />
        ))}
      </Form.Dropdown>
    );
  }
  if (date) return <Form.DatePicker {...props} type={Form.DatePicker.Type.Date} />;
  if (long) return <Form.TextArea {...props} placeholder={placeholder} />;
  return <Form.TextField {...props} placeholder={placeholder} />;
}

/** The form of a command, or with `all` a form with every field of the tool. The answer opens on top of it. */
export function ToolForm({ name, all = false }: { name: string; all?: boolean }) {
  const tool = TOOLS.find((t) => t.name === name) as Tool;
  const questions = questionsFor(tool, all);
  const [values, setValues] = useState(() => settle(questions, {}));
  const [errors, setErrors] = useState<Record<string, string | undefined>>({});
  const [isLoading, setIsLoading] = useState(false);
  const { push } = useNavigation();

  // Only the answer to the latest question opens, and none after the person has left the form.
  const latest = useRef(0);
  useEffect(
    () => () => {
      latest.current += 1;
    },
    [],
  );

  async function submit(typed: Form.Values) {
    const { input, errors: found } = collect(questions, typed);
    setErrors(found);
    if (Object.keys(found).length) return;
    latest.current += 1;
    const mine = latest.current;
    const isCurrent = () => latest.current === mine;
    setIsLoading(true);
    try {
      const answer = await ask(name, input);
      const text = answerText(answer);
      if (isCurrent()) push(<AnswerView title={tool.title} answer={answer} text={text} />);
    } catch (err) {
      if (!isCurrent()) return;
      if (err instanceof KeyNeeded) push(<KeyView message={messageOf(err)} />);
      else await showFailureToast(err, { title: "No Answer", message: messageOf(err) });
    } finally {
      if (isCurrent()) setIsLoading(false);
    }
  }

  return (
    <Form
      navigationTitle={all ? tool.title : undefined}
      isLoading={isLoading}
      actions={
        <ActionPanel>
          <Action.SubmitForm title="Get Answer" icon={Icon.MagnifyingGlass} onSubmit={submit} />
        </ActionPanel>
      }
    >
      <Form.Description text={tool.summary} />
      {questions
        .filter(({ asked }) => asked(values))
        .map((question) => (
          <Item
            key={question.id}
            question={question}
            values={values}
            error={errors[question.id]}
            onChange={(value) => {
              setValues((before) => settle(questions, { ...before, [question.id]: value }));
              setErrors((before) => ({ ...before, [question.id]: undefined }));
            }}
          />
        ))}
    </Form>
  );
}
