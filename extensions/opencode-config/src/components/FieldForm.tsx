import { Action, ActionPanel, Form, Icon, useNavigation } from "@raycast/api";
import { ReactNode, useState } from "react";
import type { JsonPath } from "../lib/config-file";
import type { FieldInfo } from "../lib/schema";
import type { Scope } from "../lib/scope";
import { isSecretLocation } from "../lib/secrets";
import { suggestionKindFor } from "../lib/suggestions";
import {
  Editor,
  EditorKind,
  formatStringMap,
  humanizeKey,
  parseJsonInput,
  parseNumberInput,
  parseStringList,
  parseStringMap,
  Parsed,
  previewValue,
  toJsonText,
} from "../lib/values";
import { commit } from "./commit";
import { SuggestField, UNSET } from "./SuggestField";

export interface FieldFormProps {
  scope: Scope;
  path: JsonPath;
  editor: Editor;
  value: unknown;
  /** Effective value from other layers, shown as a hint when this file doesn't set it. */
  inheritedHint?: string;
  /** Force the raw JSON editor. */
  json?: boolean;
  /** Form title; defaults to the humanized key. */
  title?: string;
  /**
   * Save the value some other way (e.g. replace a whole list). Return true when saved. When absent,
   * the value is written to `path` in the scope's file.
   */
  onSubmitValue?: (value: unknown) => Promise<boolean>;
  onSaved?: () => void;
}

function enumOptions(info: FieldInfo): { title: string; value: string }[] {
  return (info.enumValues ?? []).map((v) => ({ title: previewValue(v), value: JSON.stringify(v) }));
}

/** Header maps read better as `Name: value`; everything else uses `NAME=value`. */
function mapSeparator(path: JsonPath): "=" | ": " {
  return String(path[path.length - 1]) === "headers" ? ": " : "=";
}

/** Editors whose text can't say `null`: a nullable setting gets a separate "None" switch. */
const NEEDS_NULL_SWITCH: EditorKind[] = ["text", "number", "string-list", "string-map"];

function initialText(kind: EditorKind, value: unknown, path: JsonPath, suggested: boolean): string {
  if (value === undefined) return kind === "enum" || kind === "boolean" || suggested ? UNSET : "";
  // In text controls `null` is a value of its own (the None switch), never the text "null".
  // Dropdowns have a None item, and the JSON editor can say `null` itself.
  if (value === null) return NEEDS_NULL_SWITCH.includes(kind) ? (suggested ? UNSET : "") : "null";
  switch (kind) {
    case "enum":
    case "boolean":
      return JSON.stringify(value);
    case "text":
      return typeof value === "string" ? value : JSON.stringify(value);
    case "number":
      return String(value);
    case "string-list":
      return Array.isArray(value) ? value.join("\n") : "";
    case "string-map":
      return formatStringMap(value, mapSeparator(path));
    default:
      return toJsonText(value);
  }
}

function parseInput(kind: EditorKind, editor: Editor, text: string, path: JsonPath): Parsed {
  if (text === UNSET) return { value: undefined };
  switch (kind) {
    case "enum":
    case "boolean":
      return { value: JSON.parse(text) };
    case "text":
      return { value: text === "" ? undefined : text };
    case "number":
      return parseNumberInput(text, editor.info.node, editor.info.kind === "integer");
    case "string-list":
      return { value: parseStringList(text) };
    case "string-map":
      return parseStringMap(text, mapSeparator(path) === ": " ? ":" : "=");
    default:
      return parseJsonInput(text);
  }
}

const NOTES: Partial<Record<EditorKind, string>> = {
  "string-list": "One entry per line. Leave empty to remove the setting.",
  json: "Enter JSON. Leave empty to remove the setting. The value is checked against the OpenCode schema before saving.",
  text: "Leave empty to remove the setting.",
  number: "Leave empty to remove the setting.",
};

export function FieldForm(props: FieldFormProps) {
  const { scope, path, editor, value, inheritedHint, json, onSubmitValue, onSaved } = props;
  const { pop, push } = useNavigation();
  const kind: EditorKind = json ? "json" : editor.kind;
  const suggestion = kind === "text" ? suggestionKindFor(scope.fileKind, path) : undefined;
  const [text, setText] = useState(() => initialText(kind, value, path, Boolean(suggestion)));
  const nullSwitch = editor.info.nullable && NEEDS_NULL_SWITCH.includes(kind);
  const [isNull, setIsNull] = useState(value === null);
  const [error, setError] = useState<string | undefined>();
  const title = props.title ?? humanizeKey(String(path[path.length - 1]));
  const secret = kind === "text" && isSecretLocation(path);

  async function submit() {
    const parsed: Parsed = nullSwitch && isNull ? { value: null } : parseInput(kind, editor, text, path);
    if (parsed.error !== undefined) {
      setError(parsed.error);
      return;
    }
    const saved = onSubmitValue
      ? await onSubmitValue(parsed.value)
      : await commit(
          scope,
          [{ path, value: parsed.value }],
          parsed.value === undefined ? `Removed ${title}` : `Saved ${title}`,
        );
    if (saved) {
      onSaved?.();
      pop();
    }
  }

  const onChange = (next: string) => {
    setText(next);
    if (error) setError(undefined);
  };

  const unsetTitle = inheritedHint ? `Not Set (inherits ${inheritedHint})` : "Not Set";
  const placeholder = inheritedHint ? `Inherited: ${inheritedHint}` : "Not set — OpenCode uses its default";
  const common = { id: "value", title, error, value: text, onChange };

  let control: ReactNode;
  switch (kind) {
    case "boolean":
      control = (
        <Form.Dropdown {...common}>
          <Form.Dropdown.Item title={unsetTitle} value={UNSET} />
          <Form.Dropdown.Item title="On" value="true" />
          <Form.Dropdown.Item title="Off" value="false" />
          {editor.info.nullable && <Form.Dropdown.Item title="None (null)" value="null" />}
        </Form.Dropdown>
      );
      break;
    case "enum":
      control = (
        <Form.Dropdown {...common}>
          <Form.Dropdown.Item title={unsetTitle} value={UNSET} />
          {enumOptions(editor.info).map((option) => (
            <Form.Dropdown.Item key={option.value} title={option.title} value={option.value} />
          ))}
          {editor.info.nullable && !editor.info.enumValues?.includes(null) && (
            <Form.Dropdown.Item title="None (null)" value="null" />
          )}
        </Form.Dropdown>
      );
      break;
    case "text":
      control = suggestion ? (
        <SuggestField {...common} kind={suggestion} scope={scope} unsetTitle={unsetTitle} />
      ) : secret ? (
        <Form.PasswordField
          {...common}
          placeholder="Value, {env:NAME} or {file:~/path}"
          info="Prefer {env:NAME} or {file:~/path} so the key isn't stored in this file."
        />
      ) : (
        <Form.TextField {...common} placeholder={placeholder} />
      );
      break;
    case "number":
      control = <Form.TextField {...common} placeholder={placeholder} />;
      break;
    case "string-list":
      control = <Form.TextArea {...common} placeholder={inheritedHint ? placeholder : "One entry per line"} />;
      break;
    case "string-map": {
      const separator = mapSeparator(path);
      control = (
        <Form.TextArea
          {...common}
          placeholder={separator === ": " ? "Authorization: Bearer {env:TOKEN}" : "NAME=value"}
          info={`One ${separator === ": " ? "Name: value" : "NAME=value"} pair per line. Use {env:NAME} or {file:~/path} for secrets.`}
        />
      );
      break;
    }
    default:
      control = <Form.TextArea {...common} placeholder={'{\n  "key": "value"\n}'} enableMarkdown={false} />;
  }

  const description = editor.info.description ?? "No description in the OpenCode schema.";
  const note = suggestion
    ? "Pick a suggestion or type any value in the search field."
    : kind === "string-map"
      ? "Leave empty to remove the setting."
      : NOTES[kind];

  return (
    <Form
      navigationTitle={title}
      actions={
        <ActionPanel>
          <Action.SubmitForm title="Save" icon={Icon.Check} onSubmit={submit} />
          {kind !== "json" && (
            <Action
              title="Edit as JSON"
              icon={Icon.Code}
              shortcut={{ modifiers: ["cmd"], key: "j" }}
              onAction={() =>
                push(
                  <FieldForm
                    {...props}
                    json
                    onSaved={() => {
                      onSaved?.();
                      pop();
                    }}
                  />,
                )
              }
            />
          )}
        </ActionPanel>
      }
    >
      <Form.Description title="Setting" text={path.join(".")} />
      <Form.Description title="About" text={description} />
      {nullSwitch && (
        <Form.Checkbox
          id="null"
          title="None"
          label="Set to null"
          info="Writes null, which is different from leaving the setting out."
          value={isNull}
          onChange={setIsNull}
        />
      )}
      {!(nullSwitch && isNull) && control}
      {note && !(nullSwitch && isNull) && <Form.Description text={note} />}
      {editor.info.deprecated && (
        <Form.Description
          title="Outdated"
          text="This key is deprecated in OpenCode V2. It still works, but consider migrating."
        />
      )}
    </Form>
  );
}
