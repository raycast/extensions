import { Action, ActionPanel, Form, Icon, showHUD } from "@raycast/api";
import { basename, dirname, join } from "node:path";
import { useState } from "react";
import { recordOperation } from "../lib/actions/flows";
import { errnoCode } from "../lib/errors";
import { showFailure } from "../lib/feedback";
import { splitName } from "../lib/filesystem/names";
import { fingerprint } from "../lib/filesystem/stat";
import { renameSafely } from "../lib/filesystem/transfer";
import type { Preferences } from "../lib/prefs";
import { validateFileName } from "../lib/validation/filename";

export function RenameForm({ path, prefs }: { path: string; prefs: Preferences }) {
  const current = basename(path);
  const [error, setError] = useState<string | undefined>();

  async function submit(values: { name: string }) {
    const check = validateFileName(values.name);
    if (!check.ok) {
      setError(check.reason);
      return;
    }
    if (check.name === current) {
      await showHUD("Name unchanged");
      return;
    }
    const target = join(dirname(path), check.name);
    try {
      await renameSafely(path, target);
    } catch (e) {
      if (errnoCode(e) === "EEXIST") {
        setError(`“${check.name}” already exists here`);
        return;
      }
      await showFailure(e);
      return;
    }
    const print = await fingerprint(target, { tree: true });
    if (print) {
      await recordOperation(prefs, "rename", `Renamed ${current} to ${check.name}`, [
        { path: target, originalPath: path, fingerprint: print },
      ]);
    }
    await showHUD(`Renamed to “${check.name}”`);
  }

  return (
    <Form
      navigationTitle={`Rename ${current}`}
      actions={
        <ActionPanel>
          <Action.SubmitForm title="Rename" icon={Icon.Pencil} onSubmit={submit} />
        </ActionPanel>
      }
    >
      <Form.TextField
        placeholder="New name"
        id="name"
        title="New Name"
        defaultValue={current}
        error={error}
        onChange={() => error && setError(undefined)}
        info={splitName(current).ext ? `Extension: ${splitName(current).ext}` : undefined}
      />
    </Form>
  );
}
