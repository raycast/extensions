import { Form } from "@raycast/api";
import { Field, FieldType } from "~/types/vault";
import { customFieldId, FieldSpec, withCurrentOption } from "./editItemValues";

export type FieldBinding = {
  showSecrets: boolean;
  text: (id: string) => Form.ItemProps<string>;
  checkbox: (id: string) => Form.ItemProps<boolean>;
};

type InputFieldProps = { id: string; title: string; placeholder: string; secret?: boolean; bind: FieldBinding };

function InputField({ id, title, placeholder, secret, bind }: InputFieldProps) {
  const Input = secret && !bind.showSecrets ? Form.PasswordField : Form.TextField;
  return <Input {...bind.text(id)} title={title} placeholder={placeholder} />;
}

type SpecFieldsProps = { fields: FieldSpec[]; toId: (key: string) => string; bind: FieldBinding };

export function SpecFields({ fields, toId, bind }: SpecFieldsProps) {
  return (
    <>
      {fields.map(({ key, title, placeholder = title, secret, options }) => {
        const id = toId(key);
        if (!options) {
          return <InputField key={id} id={id} title={title} placeholder={placeholder} secret={secret} bind={bind} />;
        }
        const props = bind.text(id);
        return (
          <Form.Dropdown key={id} {...props} title={title}>
            <Form.Dropdown.Item value="" title="—" />
            {withCurrentOption(options, props.value ?? "").map((option) => (
              <Form.Dropdown.Item key={option} value={option} title={option} />
            ))}
          </Form.Dropdown>
        );
      })}
    </>
  );
}

type CustomFieldsProps = { fields: Field[]; bind: FieldBinding };

export function CustomFields({ fields, bind }: CustomFieldsProps) {
  if (fields.length === 0) return null;
  return (
    <>
      <Form.Separator />
      <Form.Description title="Custom Fields" text="Values can be edited here; add or remove fields in Bitwarden" />
      {fields.map((field, index) => {
        const id = customFieldId(index);
        const title = field.name || `Field ${index + 1}`;
        if (field.type === FieldType.BOOLEAN)
          return <Form.Checkbox key={id} {...bind.checkbox(id)} title={title} label="" />;
        if (field.type === FieldType.LINKED) return <Form.Description key={id} title={title} text="Linked field" />;
        const secret = field.type === FieldType.HIDDEN;
        return <InputField key={id} id={id} title={title} placeholder="Value" secret={secret} bind={bind} />;
      })}
    </>
  );
}
