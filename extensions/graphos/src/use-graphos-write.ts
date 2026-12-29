import { showToast, Toast } from "@raycast/api";
import { showFailureToast } from "@raycast/utils";
import { GraphQLError } from "graphql/error";
import { useRef, useState } from "react";

export function useGraphOSWrite() {
  const busy = useRef(false);
  const [saving, setSaving] = useState(false);
  async function perform(title: string, write: () => Promise<string | undefined>) {
    if (busy.current) return;
    busy.current = true;
    setSaving(true);
    let success;
    try {
      success = await write();
    } catch (error) {
      const message =
        error instanceof GraphQLError
          ? "Check the GraphQL syntax before saving."
          : error instanceof Error
            ? error.message
            : "Refresh the list before trying again.";
      await showFailureToast(new Error(message), { title });
    } finally {
      busy.current = false;
      setSaving(false);
    }
    if (success) await showToast({ style: Toast.Style.Success, title: success });
  }
  return { perform, saving };
}
