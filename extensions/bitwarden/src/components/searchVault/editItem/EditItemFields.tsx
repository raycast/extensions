import { Form } from "@raycast/api";
import { Field, FieldType } from "~/types/vault";
import { customFieldId, EditItemValues, FieldSpec, withCurrentOption } from "./editItemValues";

export type SecretControl = {
  isShown: boolean;
  values: Record<string, string>;
  onChange: (id: string, value: string) => void;
};

type SecretFieldProps = { id: string; title: string; secrets: SecretControl };

function SecretField({ id, title, secrets }: SecretFieldProps) {
  const InputField = secrets.isShown ? Form.TextField : Form.PasswordField;
  return (
    <InputField
      id={id}
      title={title}
      value={secrets.values[id] ?? ""}
      onChange={(value) => secrets.onChange(id, value)}
    />
  );
}

type SpecFieldsProps = {
  fields: FieldSpec[];
  toId: (key: string) => string;
  defaults: EditItemValues;
  secrets: SecretControl;
};

export function SpecFields({ fields, toId, defaults, secrets }: SpecFieldsProps) {
  return (
    <>
      {fields.map(({ key, title, secret, options }) => {
        const id = toId(key);
        if (secret) return <SecretField key={id} id={id} title={title} secrets={secrets} />;
        if (options) {
          const current = String(defaults[id] ?? "");
          return (
            <Form.Dropdown key={id} id={id} title={title} defaultValue={current}>
              <Form.Dropdown.Item value="" title="—" />
              {withCurrentOption(options, current).map((option) => (
                <Form.Dropdown.Item key={option} value={option} title={option} />
              ))}
            </Form.Dropdown>
          );
        }
        return <Form.TextField key={id} id={id} title={title} defaultValue={String(defaults[id] ?? "")} />;
      })}
    </>
  );
}

type CustomFieldsProps = { fields: Field[]; defaults: EditItemValues; secrets: SecretControl };

export function CustomFields({ fields, defaults, secrets }: CustomFieldsProps) {
  if (fields.length === 0) return null;
  return (
    <>
      <Form.Separator />
      <Form.Description title="Custom Fields" text="Values can be edited here; add or remove fields in Bitwarden" />
      {fields.map((field, index) => {
        const id = customFieldId(index);
        const title = field.name || `Field ${index + 1}`;
        if (field.type === FieldType.HIDDEN) return <SecretField key={id} id={id} title={title} secrets={secrets} />;
        if (field.type === FieldType.BOOLEAN) {
          return <Form.Checkbox key={id} id={id} title={title} label="" defaultValue={defaults[id] === true} />;
        }
        if (field.type === FieldType.LINKED) return <Form.Description key={id} title={title} text="Linked field" />;
        return <Form.TextField key={id} id={id} title={title} defaultValue={String(defaults[id] ?? "")} />;
      })}
    </>
  );
}
