import { Form } from "@raycast/api";
import { machineMode } from "../lib/herdr";
import type { HerdrTarget } from "../lib/types";

/** A local directory picker, or a path field for a remote Herdr machine. */
export function DirectoryField({
  id,
  title,
  value,
  onChange,
  autoFocus,
  target,
}: {
  id: string;
  title: string;
  value: string[];
  onChange: (value: string[]) => void;
  autoFocus?: boolean;
  target?: HerdrTarget;
}) {
  const remoteLabel =
    target?.kind === "machine" ? target.label : target ? undefined : machineMode() ? "Selected Machine" : undefined;
  if (remoteLabel) {
    return (
      <Form.TextField
        id={id}
        title={title}
        placeholder={`Absolute path or ~ on ${remoteLabel}`}
        value={value[0] ?? ""}
        onChange={(path) => onChange(path ? [path] : [])}
        autoFocus={autoFocus}
      />
    );
  }
  return (
    <Form.FilePicker
      id={id}
      title={title}
      value={value}
      onChange={onChange}
      allowMultipleSelection={false}
      canChooseDirectories
      canChooseFiles={false}
      autoFocus={autoFocus}
    />
  );
}
