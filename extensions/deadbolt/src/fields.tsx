import {
  Action,
  ActionPanel,
  Clipboard,
  Icon,
  Keyboard,
  List,
  Toast,
  showHUD,
} from "@raycast/api";
import { useCachedPromise } from "@raycast/utils";
import { useEffect } from "react";
import { DeadboltError, DeadboltItem, fieldNames, get } from "./deadbolt";

/** Copy a value and keep it out of clipboard history. */
export async function copySecret(value: string, what: string) {
  await Clipboard.copy(value, { concealed: true });
  await showHUD(`Copied ${what}`);
}

/** Show a Deadbolt failure as a toast. */
export async function toastError(err: unknown) {
  const error = err instanceof DeadboltError ? err : new Error(String(err));
  const toast = new Toast({
    style: Toast.Style.Failure,
    title: error.message,
    message:
      error instanceof DeadboltError && error.kind === "cli"
        ? "Check the binary path in preferences."
        : undefined,
  });
  await toast.show();
}

/** Every field of one item; Enter copies each value to the clipboard. */
export function FieldsList({ bin, item }: { bin: string; item: DeadboltItem }) {
  const { isLoading, data, error } = useCachedPromise(fieldNames, [
    bin,
    item.id,
  ]);

  useEffect(() => {
    if (error) void toastError(error);
  }, [error]);

  return (
    <List
      isLoading={isLoading}
      navigationTitle={item.label}
      searchBarPlaceholder="Search fields…"
    >
      <List.EmptyView title="No fields found" icon={Icon.Eye} />
      {(data ?? []).map((field) => (
        <List.Item
          key={field}
          title={field}
          icon={Icon.Text}
          actions={
            <ActionPanel>
              <Action
                title={`Copy ${field}`}
                icon={Icon.CopyClipboard}
                onAction={async () => {
                  try {
                    await copySecret(await get(bin, item.id, field), field);
                  } catch (err) {
                    await toastError(err);
                  }
                }}
              />
              <Action
                title="Copy Reference"
                icon={Icon.Link}
                shortcut={Keyboard.Shortcut.Common.Copy}
                onAction={async () => {
                  const ref = `deadbolt://${item.id}/${field}`;
                  await Clipboard.copy(ref);
                  await showHUD(`Copied ${ref}`);
                }}
              />
            </ActionPanel>
          }
        />
      ))}
    </List>
  );
}
