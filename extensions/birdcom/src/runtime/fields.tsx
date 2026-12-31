import { Form } from "@raycast/api";
import { Fragment, useState } from "react";
import type { useForm } from "@raycast/utils";
import { basename } from "node:path";
import type { Field, Values, Picker } from "./types";
import { label, objectFields } from "./forms";
import { route } from "./catalog";
import { useRows } from "./hooks";
import { MapActions, MapField } from "./map-fields";
import { CollectionAction, CollectionField, isCollection } from "./collection-fields";

export function InputFields({
  fields,
  values,
  setValues,
  itemProps,
  prefix = "",
  pickers = {},
  advanced = true,
}: {
  fields: Field[];
  values: Values;
  setValues: (values: Values) => void;
  itemProps: ReturnType<typeof useForm<Values>>["itemProps"];
  prefix?: string;
  pickers?: Record<string, Picker>;
  advanced?: boolean;
}) {
  return (
    <>
      {fields.map((field) => {
        const id = prefix + field.name;
        const title =
          id === "template.id"
            ? "Template"
            : id === "template.variables"
              ? "Template Variables"
              : id === "text" || id === "text.body"
                ? "Message"
                : id === "name.formatted_name"
                  ? "Full Name"
                  : id.startsWith("name.")
                    ? label(id.slice(5))
                    : id === "org.title"
                      ? "Job Title"
                      : id === "text.body"
                        ? "Message"
                        : label(id.replaceAll(".", " "));
        const binding = itemProps[id];
        const common = {
          ...binding,
          defaultValue: undefined,
          id,
          title,
          info: field.description,
          error: binding.error ?? undefined,
        };
        // A field can change another field's requirements, so clear schema errors together.
        const onChange = (value: unknown) => setValues({ ...values, [id]: value });
        if (pickers[id])
          return (
            <PickerField
              key={id}
              {...common}
              picker={pickers[id]}
              value={String(values[id] ?? "")}
              onChange={onChange}
            />
          );
        if (field.kind === "object")
          return (
            <InputFields
              key={id}
              fields={[...objectFields(field, values, id + ".")]
                .filter((child) => advanced || child.required || !["object"].includes(child.kind))
                .sort(
                  (a, b) =>
                    Number(field.variants?.some((branch) => branch.field === b.name)) -
                      Number(field.variants?.some((branch) => branch.field === a.name)) ||
                    Number(b.required) - Number(a.required) ||
                    Number(b.name === "body") - Number(a.name === "body"),
                )}
              values={values}
              setValues={setValues}
              itemProps={itemProps}
              prefix={id + "."}
              pickers={pickers}
              advanced={advanced}
            />
          );
        if (field.kind === "map")
          return <MapField key={id} {...common} field={field} value={values[id]} onChange={onChange} />;
        if (field.const !== undefined) return <Form.Description key={id} title={title} text={label(field.const)} />;
        if (isCollection(field))
          return (
            <CollectionField
              key={id}
              field={field}
              id={id}
              value={values[id]}
              onChange={onChange}
              error={binding.error ?? undefined}
            />
          );
        if (field.kind === "files") {
          const files = Array.isArray(values[id]) ? (values[id] as string[]) : [];
          const options = (values[id + ".options"] ?? {}) as Record<string, Values>;
          return (
            <Fragment key={id}>
              <Form.FilePicker
                {...common}
                value={files}
                onChange={onChange}
                canChooseDirectories={false}
                allowMultipleSelection
              />
              {files.length > 0 && (
                <Form.Checkbox
                  id={id + ".showOptions"}
                  label="Edit attachment names and inline image options"
                  value={Boolean(values[id + ".showOptions"])}
                  onChange={(next) => setValues({ ...values, [id + ".showOptions"]: next })}
                />
              )}
              {Boolean(values[id + ".showOptions"]) &&
                files.map((path, index) => (
                  <Fragment key={path}>
                    <Form.Description title={`Attachment ${index + 1}`} text={basename(path)} />
                    {(field.fields ?? [])
                      .filter((child) => child.name !== "content")
                      .map((child) => (
                        <Form.TextField
                          key={child.name}
                          id={`${id}.${index}.${child.name}`}
                          title={label(child.name)}
                          placeholder={
                            child.name === "filename"
                              ? "invoice.pdf"
                              : child.name === "content_type"
                                ? "application/pdf"
                                : "logo"
                          }
                          info={child.description}
                          value={String(
                            options[path]?.[child.name] ?? (child.name === "filename" ? basename(path) : ""),
                          )}
                          onChange={(next) =>
                            setValues({
                              ...values,
                              [id + ".options"]: {
                                ...options,
                                [path]: {
                                  ...options[path],
                                  [child.name]: next,
                                },
                              },
                            })
                          }
                        />
                      ))}
                  </Fragment>
                ))}
            </Fragment>
          );
        }
        if (field.kind === "boolean" || field.kind === "enum")
          return (
            <Form.Dropdown key={id} {...common} value={String(values[id] ?? "")} onChange={onChange}>
              <Form.Dropdown.Item value="" title={field.required ? "Select…" : "Use Bird Default"} />
              {(field.kind === "boolean" ? ["true", "false"] : (field.values ?? [])).map((value) => (
                <Form.Dropdown.Item
                  key={value}
                  value={value}
                  title={value === "true" ? "Yes" : value === "false" ? "No" : label(value)}
                />
              ))}
            </Form.Dropdown>
          );
        if (field.kind === "date")
          return (
            <Form.DatePicker
              key={id}
              {...common}
              value={values[id] instanceof Date ? (values[id] as Date) : null}
              onChange={onChange}
            />
          );
        if (field.kind === "list" && field.values?.length)
          return (
            <Form.TagPicker key={id} {...common} value={(values[id] as string[]) ?? []} onChange={onChange}>
              {field.values.map((value) => (
                <Form.TagPicker.Item key={value} value={value} title={label(value)} />
              ))}
            </Form.TagPicker>
          );
        const multiline =
          field.kind === "json" || field.kind === "list" || ["body", "text", "html"].includes(field.name);
        const props = {
          ...common,
          value: String(values[id] ?? ""),
          onChange,
          placeholder:
            field.kind === "list"
              ? "One value per line"
              : field.kind === "json"
                ? "JSON"
                : ["text", "text.body"].includes(id)
                  ? "Write your message…"
                  : id === "subject"
                    ? "Subject line"
                    : `Enter ${title.toLowerCase()}…`,
        };
        return multiline ? <Form.TextArea key={id} {...props} /> : <Form.TextField key={id} {...props} />;
      })}
    </>
  );
}

export function InputActions({
  fields,
  values,
  setValues,
  prefix = "",
}: {
  fields: Field[];
  values: Values;
  setValues: (values: Values) => void;
  prefix?: string;
}) {
  return (
    <>
      <MapActions
        fields={fields.filter((field) => field.kind === "map")}
        values={values}
        setValues={setValues}
        prefix={prefix}
      />
      {fields.map((field) => {
        const id = prefix + field.name;
        if (field.kind === "object")
          return (
            <InputActions
              key={id}
              fields={objectFields(field, values, id + ".")}
              values={values}
              setValues={setValues}
              prefix={id + "."}
            />
          );
        if (!isCollection(field)) return null;
        return (
          <CollectionAction
            key={id}
            field={field}
            id={id}
            value={values[id]}
            onChange={(next) => setValues({ ...values, [id]: next })}
          />
        );
      })}
    </>
  );
}

function PickerField({
  picker,
  value,
  onChange,
  ...props
}: {
  picker: Picker;
  id: string;
  title: string;
  info?: string;
  error?: string;
  value: string;
  onChange: (value: string) => void;
}) {
  const [manual, setManual] = useState(false);
  if (manual)
    return (
      <Form.TextField
        {...props}
        value={value}
        onChange={onChange}
        placeholder={`Enter ${props.title.toLowerCase()}…`}
      />
    );
  return (
    <PickerDropdown {...props} picker={picker} value={value} onChange={onChange} onManual={() => setManual(true)} />
  );
}

function PickerDropdown({
  picker,
  value,
  onChange,
  onManual,
  ...props
}: {
  picker: Picker;
  id: string;
  title: string;
  info?: string;
  error?: string;
  value: string;
  onChange: (value: string) => void;
  onManual: () => void;
}) {
  const { data = [], isLoading, error, pagination } = useRows(route(picker.route), {}, picker.query);
  return (
    <Form.Dropdown
      {...props}
      error={props.error ?? error?.message}
      value={value}
      isLoading={isLoading}
      onChange={(next) => {
        if (next === "__more") pagination?.onLoadMore();
        else if (next === "__manual") onManual();
        else onChange(next);
      }}
    >
      <Form.Dropdown.Item value="" title="Select…" />
      {value && !data.some(({ record }) => String(record[picker.value]) === value) && (
        <Form.Dropdown.Item value={value} title={value} />
      )}
      {data
        .filter(
          ({ record }) =>
            (!picker.status || record.status === picker.status) &&
            !picker.excludedStatuses?.includes(String(record.status)) &&
            typeof record[picker.value] === "string" &&
            record[picker.value] !== "",
        )
        .map(({ record }) => (
          <Form.Dropdown.Item
            key={String(record[picker.value])}
            value={String(record[picker.value])}
            title={
              picker.value === "phone_number" && record[picker.label] && record[picker.label] !== record[picker.value]
                ? `${record[picker.label]} (${record[picker.value]})`
                : String(record[picker.label] || record[picker.value])
            }
            keywords={[String(record[picker.value])]}
          />
        ))}
      {pagination?.hasMore && <Form.Dropdown.Item value="__more" title="Load More…" />}
      <Form.Dropdown.Item value="__manual" title="Enter a Value…" />
    </Form.Dropdown>
  );
}
