import { Color, Icon, List } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { basename } from "node:path";
import { readTextContents } from "../lib/actions/paths";
import { describeError } from "../lib/errors";
import { splitName } from "../lib/filesystem/names";
import { MAX_TEMPLATE_BYTES } from "../lib/templates/custom";
import { TemplateForm } from "./TemplateForm";

/** Opens the template form filled from a text file: its extension (or exact name for dotfiles) and contents. */
export function TemplateFromFile({ path }: { path: string }) {
  const { data, isLoading, error } = usePromise(
    async (p: string) => {
      const content = await readTextContents([p]);
      if (Buffer.byteLength(content) > MAX_TEMPLATE_BYTES) {
        throw new Error("The file is larger than 256 KB");
      }
      return content;
    },
    [path],
  );
  if (error) {
    const { title, message } = describeError(error);
    return (
      <List>
        <List.EmptyView
          icon={{ source: Icon.ExclamationMark, tintColor: Color.Orange }}
          title={title}
          description={message}
        />
      </List>
    );
  }
  if (isLoading || data === undefined) {
    return <List isLoading />;
  }
  const name = basename(path);
  const { base, ext } = splitName(name);
  const exact = !ext || name.startsWith(".");
  return (
    <TemplateForm
      initial={{
        label: exact ? name : base,
        category: "Custom",
        ...(exact ? { fixedName: name } : { extension: ext.slice(1).toLowerCase() }),
        content: data,
      }}
    />
  );
}
