import { Action, ActionPanel, Detail, Form, Icon, Keyboard, List, showInFinder, useNavigation } from "@raycast/api";
import { useForm } from "@raycast/utils";
import { readFile, writeFile } from "node:fs/promises";
import { homedir } from "node:os";
import { existsSync } from "node:fs";
import { basename, join, parse } from "node:path";
import { useEffect, useRef, useState } from "react";
import { runChange, waitUntilBack } from "./components";
import {
  changeAdminPassword,
  diagnosticStep,
  runAction,
  tableClear,
  tableInsert,
  tableRemove,
  tableUpdate,
  type FormValues,
} from "./lib/api";
import { withRouter } from "./lib/session";
import type { FieldSpec, PageAction, RowAction, TableSection } from "./lib/settings-spec";
import { errorMessage } from "./lib/format";

// ---------- Page actions ----------

/** Saves to Downloads without replacing an earlier file: "config.bin" becomes "config 2.bin" and so on. */
async function saveDownload(data: Buffer, name: string): Promise<string> {
  const { name: stem, ext } = parse(basename(name));
  let file = `${stem}${ext}`;
  for (let n = 2; existsSync(join(homedir(), "Downloads", file)); n++) file = `${stem} ${n}${ext}`;
  const path = join(homedir(), "Downloads", file);
  await writeFile(path, data, { flag: "wx" });
  await showInFinder(path).catch(() => undefined);
  return `Saved to Downloads/${file}`;
}

async function runPageAction(action: PageAction, files?: string[]) {
  const done = await runChange(
    `${action.title.replace(/…$/, "")}…`,
    `${action.title.replace(/…$/, "")} Done`,
    async (client) => {
      if (action.download) {
        const { data, fileName } = await client.download(action.form, action.params);
        return saveDownload(data, fileName ?? action.download);
      }
      if (action.upload) {
        const path = files?.[0];
        if (!path) throw new Error("Pick a file first.");
        await client.upload(action.form, action.params, action.upload.field, basename(path), await readFile(path));
        // The web interface asks for the result right after the upload; that starts the restart, which may
        // drop the connection. Explicit refusals still fail the action.
        if (action.then) await runAction(client, action.then.form, action.then.params, { ignoreResponse: true });
        return action.result?.(undefined);
      }
      let data = await runAction(client, action.form, action.params, { ignoreResponse: action.ignoreResponse });
      if (action.poll) {
        // Some actions run on the router for a while, e.g. generating a certificate; wait for them to finish.
        for (let i = 0; i < action.poll.tries; i++) {
          await new Promise((r) => setTimeout(r, 2000));
          data = await runAction(client, action.poll.form, action.poll.params);
          if (action.poll.done(data)) break;
        }
        if (!action.poll.done(data)) throw new Error("The router didn't finish in time. Check the page again later.");
        const failure = action.poll.failed?.(data);
        if (failure) throw new Error(failure);
      }
      if (action.then) await runAction(client, action.then.form, action.then.params, { ignoreResponse: true });
      return action.result?.(data);
    },
    action.confirm
      ? {
          title: `${action.title.replace(/…$/, "")}?`,
          message: action.confirm,
          primary: action.title.replace(/…$/, ""),
        }
      : undefined,
  );
  if (done && action.restarts) void waitUntilBack();
  return done;
}

function UploadForm({ action }: { action: PageAction }) {
  const { pop } = useNavigation();
  return (
    <Form
      navigationTitle={action.title.replace(/…$/, "")}
      actions={
        <ActionPanel>
          <Action.SubmitForm
            title={action.title.replace(/…$/, "")}
            icon={Icon.Upload}
            style={action.destructive ? Action.Style.Destructive : undefined}
            onSubmit={async (values: { file: string[] }) => {
              if (await runPageAction(action, values.file)) pop();
            }}
          />
        </ActionPanel>
      }
    >
      <Form.FilePicker id="file" title={action.upload?.title ?? "File"} allowMultipleSelection={false} />
      {action.confirm && <Form.Description text={action.confirm} />}
    </Form>
  );
}

function AdminPasswordForm() {
  const { pop } = useNavigation();
  const { handleSubmit, itemProps } = useForm<{ old: string; next: string; confirm: string }>({
    validation: {
      old: (v) => (v ? undefined : "Enter the current password"),
      next: (v) => (!v ? "Enter a new password" : v.length > 32 ? "Use at most 32 characters" : undefined),
      confirm: (v) => (v ? undefined : "Repeat the new password"),
    },
    async onSubmit(values) {
      if (values.next !== values.confirm) {
        itemProps.confirm.onChange?.("");
        return;
      }
      const done = await runChange(
        "Changing Admin Password…",
        "Admin Password Changed",
        async (client) => {
          await changeAdminPassword(client, values.old, values.next);
          return "Update the Router Password in the extension preferences";
        },
        {
          title: "Change Admin Password?",
          message: "The extension signs in with the old password until you update it in its preferences.",
          primary: "Change",
        },
      );
      if (done) pop();
    },
  });
  return (
    <Form
      navigationTitle="Admin Password"
      actions={
        <ActionPanel>
          <Action.SubmitForm title="Change Password" icon={Icon.Key} onSubmit={handleSubmit} />
        </ActionPanel>
      }
    >
      <Form.PasswordField title="Current Password" placeholder="Password you sign in with now" {...itemProps.old} />
      <Form.PasswordField title="New Password" placeholder="Up to 32 characters" {...itemProps.next} />
      <Form.PasswordField title="Confirm New Password" placeholder="Same new password again" {...itemProps.confirm} />
    </Form>
  );
}

function DiagnosticsResult({ params }: { params: Record<string, string> }) {
  const [output, setOutput] = useState("");
  const [running, setRunning] = useState(true);
  const stopped = useRef(false);

  useEffect(() => {
    (async () => {
      try {
        let step = await withRouter((c) => diagnosticStep(c, { ...params, operation: "start" }));
        setOutput(step.result);
        for (let i = 0; i < 120 && !step.finished && !stopped.current; i++) {
          await new Promise((r) => setTimeout(r, 1000));
          step = await withRouter((c) => diagnosticStep(c, { ...params, operation: "continue" }));
          setOutput(step.result);
        }
      } catch (error) {
        setOutput((text) => `${text}\n\n${errorMessage(error)}`);
      } finally {
        setRunning(false);
      }
    })();
    return () => {
      stopped.current = true;
      withRouter((c) => diagnosticStep(c, { ...params, operation: "stop" })).catch(() => undefined);
    };
  }, []);

  return (
    <Detail
      isLoading={running}
      navigationTitle={params.type === "1" ? "Traceroute" : "Ping"}
      markdown={"```\n" + (output || "Waiting for the router…") + "\n```"}
      actions={
        <ActionPanel>
          <Action.CopyToClipboard title="Copy Result" content={output} />
        </ActionPanel>
      }
    />
  );
}

function DiagnosticsForm({ type }: { type: "0" | "1" }) {
  const { push } = useNavigation();
  const { handleSubmit, itemProps } = useForm<{ ipaddr: string; count: string; pktsize: string; ttl: string }>({
    initialValues: { count: "4", pktsize: "64", ttl: "20", ipaddr: "8.8.8.8" },
    validation: { ipaddr: (v) => (v?.trim() ? undefined : "Enter an IP address or domain name") },
    onSubmit(values) {
      const params: Record<string, string> = { type, ipaddr: values.ipaddr.trim(), timeout: "1" };
      if (type === "0") Object.assign(params, { count: values.count, pktsize: values.pktsize });
      else params.ttl = values.ttl;
      push(<DiagnosticsResult params={params} />);
    },
  });
  return (
    <Form
      navigationTitle={type === "0" ? "Ping" : "Traceroute"}
      actions={
        <ActionPanel>
          <Action.SubmitForm title="Start" icon={Icon.Play} onSubmit={handleSubmit} />
        </ActionPanel>
      }
    >
      <Form.TextField title="IP Address/Domain Name" placeholder="8.8.8.8 or example.com" {...itemProps.ipaddr} />
      {type === "0" ? (
        <>
          <Form.TextField title="Ping Count" placeholder="4" {...itemProps.count} />
          <Form.TextField title="Ping Packet Size (bytes)" placeholder="64" {...itemProps.pktsize} />
        </>
      ) : (
        <Form.TextField title="Traceroute Max TTL" placeholder="20" {...itemProps.ttl} />
      )}
    </Form>
  );
}

/** The page's buttons that aren't settings, as a list section. */
export function PageActionsSection({ title, actions }: { title: string; actions: PageAction[] }) {
  return (
    <List.Section title={title}>
      {actions.map((action) => {
        const screen =
          action.screen === "admin-password" ? (
            <AdminPasswordForm />
          ) : action.screen === "diagnostics" ? (
            <DiagnosticsForm type={action.params.type === "1" ? "1" : "0"} />
          ) : action.upload ? (
            <UploadForm action={action} />
          ) : undefined;
        return (
          <List.Item
            key={`${title}-${action.title}`}
            title={action.title}
            icon={action.icon}
            keywords={[title]}
            accessories={[
              ...(action.hint ? [{ icon: Icon.Info, tooltip: action.hint }] : []),
              { icon: screen ? Icon.ChevronRight : Icon.Play, tooltip: screen ? "Press ↩ to open" : "Press ↩ to run" },
            ]}
            actions={
              <ActionPanel>
                {screen ? (
                  <Action.Push title={action.title.replace(/…$/, "")} icon={action.icon} target={screen} />
                ) : (
                  <Action
                    title={action.title}
                    icon={action.icon}
                    style={action.destructive ? Action.Style.Destructive : undefined}
                    onAction={() => runPageAction(action)}
                  />
                )}
              </ActionPanel>
            }
          />
        );
      })}
    </List.Section>
  );
}

// ---------- List editing ----------

function isOn(field: FieldSpec, raw: unknown) {
  return raw === true || String(raw) === (field.on ?? "on");
}

/** A row's value in the router's own type: keeps booleans boolean and numbers numeric. */
function routerValue(field: FieldSpec, value: string | boolean, old: unknown): unknown {
  // Unchanged text keeps the router's own value, so details the form doesn't show survive a save.
  if (field.decode && old !== undefined && field.decode(old) === value) return old;
  if (field.encode) return field.encode(String(value), old);
  if (field.kind === "toggle") {
    const on = value === true;
    return typeof old === "boolean" ? on : on ? (field.on ?? "on") : (field.off ?? "off");
  }
  return typeof old === "number" && /^-?\d+$/.test(String(value)) ? Number(value) : value;
}

export function TableRowForm({
  section,
  row,
  onSaved,
}: {
  section: TableSection;
  row?: FormValues;
  onSaved: () => void;
}) {
  const { pop } = useNavigation();
  const edit = section.edit!;
  const initial: Record<string, string | boolean> = {};
  for (const field of edit.fields) {
    const raw = row?.[field.key] ?? edit.defaults?.[field.key];
    initial[field.key] =
      field.kind === "toggle"
        ? isOn(field, raw ?? "on")
        : field.decode
          ? field.decode(raw)
          : raw === undefined || raw === null
            ? ""
            : String(raw);
  }
  const { handleSubmit, itemProps } = useForm<Record<string, string | boolean>>({
    initialValues: initial,
    validation: Object.fromEntries(
      edit.fields
        .filter((f) => f.validate)
        .map((f) => [f.key, (v: string | boolean | undefined) => f.validate!(String(v ?? ""))]),
    ),
    async onSubmit(values) {
      const changes: Record<string, unknown> = {};
      for (const field of edit.fields) {
        // Saved pages leave passwords out; an untouched, empty secret keeps the router's current one.
        if (field.secret && row && row[field.key] === undefined && values[field.key] === "") continue;
        changes[field.key] = routerValue(field, values[field.key], row?.[field.key] ?? edit.defaults?.[field.key]);
      }
      const done = row
        ? await runChange("Saving…", "Saved", (client) =>
            tableUpdate(client, section.form, section.operation, row, edit.key, changes),
          )
        : await runChange("Adding…", "Added", (client) =>
            tableInsert(client, section.form, section.operation, { ...edit.defaults, ...changes }),
          );
      if (done) {
        onSaved();
        pop();
      }
    },
  });
  return (
    <Form
      navigationTitle={row ? `Edit ${section.title}` : `Add to ${section.title}`}
      actions={
        <ActionPanel>
          <Action.SubmitForm title={row ? "Save" : "Add"} icon={Icon.Check} onSubmit={handleSubmit} />
        </ActionPanel>
      }
    >
      {edit.fields.map((field) => {
        const props = itemProps[field.key];
        if (field.kind === "toggle")
          return (
            <Form.Checkbox
              key={field.key}
              id={field.key}
              label={field.label}
              info={field.hint}
              value={props.value as boolean}
              onChange={(v) => props.onChange?.(v)}
            />
          );
        if (field.kind === "select")
          return (
            <Form.Dropdown
              key={field.key}
              id={field.key}
              title={field.label}
              info={field.hint}
              value={String(props.value ?? "")}
              onChange={(v) => props.onChange?.(v)}
            >
              {(field.options ?? []).map((o) => (
                <Form.Dropdown.Item key={o.value} title={o.title} value={o.value} />
              ))}
            </Form.Dropdown>
          );
        const Field = field.secret ? Form.PasswordField : Form.TextField;
        return (
          <Field
            key={field.key}
            id={field.key}
            title={field.label}
            info={field.hint}
            placeholder={field.placeholder ?? field.label}
            error={props.error}
            value={String(props.value ?? "")}
            onChange={(v) => props.onChange?.(v)}
          />
        );
      })}
    </Form>
  );
}

/** Add / Edit / Delete / Clear All and row actions for one row of an editable router list. */
export function TableRowActions({
  section,
  row,
  index,
  onChanged,
}: {
  section: TableSection;
  row?: FormValues;
  index?: number;
  onChanged: () => void;
}) {
  const edit = section.edit;
  return (
    <ActionPanel.Section>
      {row &&
        section.rowActions?.map((action: RowAction) => (
          <Action
            key={action.title}
            title={action.title}
            icon={action.icon}
            style={action.destructive ? Action.Style.Destructive : undefined}
            onAction={async () => {
              const done = await runChange(
                `${action.title}…`,
                `${action.title} Done`,
                (client) => runAction(client, action.form, action.params(row)),
                action.confirm
                  ? { title: `${action.title}?`, message: action.confirm, primary: action.title }
                  : undefined,
              );
              if (done) onChanged();
            }}
          />
        ))}
      {edit && row && index !== undefined && (
        <Action.Push
          title="Edit Entry"
          icon={Icon.Pencil}
          shortcut={Keyboard.Shortcut.Common.Edit}
          target={<TableRowForm section={section} row={row} onSaved={onChanged} />}
        />
      )}
      {edit?.add && (
        <Action.Push
          title="Add Entry"
          icon={Icon.Plus}
          shortcut={Keyboard.Shortcut.Common.New}
          target={<TableRowForm section={section} onSaved={onChanged} />}
        />
      )}
      {edit?.remove && row && index !== undefined && (
        <Action
          title="Delete Entry"
          icon={Icon.Trash}
          style={Action.Style.Destructive}
          shortcut={Keyboard.Shortcut.Common.Remove}
          onAction={async () => {
            const done = await runChange(
              "Deleting…",
              "Deleted",
              (client) => tableRemove(client, section.form, section.operation, row, edit.key),
              { title: "Delete This Entry?", message: "The router removes it right away.", primary: "Delete" },
            );
            if (done) onChanged();
          }}
        />
      )}
      {section.clear && (
        <Action
          title={`Clear ${section.title}`}
          icon={Icon.Trash}
          style={Action.Style.Destructive}
          shortcut={Keyboard.Shortcut.Common.RemoveAll}
          onAction={async () => {
            const done = await runChange(
              "Clearing…",
              `${section.title} Cleared`,
              (client) => tableClear(client, section.form, section.operation, section.edit?.key ?? "key"),
              { title: `Clear ${section.title}?`, message: "Everything in this list is deleted.", primary: "Clear" },
            );
            if (done) onChanged();
          }}
        />
      )}
    </ActionPanel.Section>
  );
}
