import {
  Action,
  ActionPanel,
  Alert,
  Color,
  confirmAlert,
  Detail,
  Form,
  Icon,
  Keyboard,
  List,
  showToast,
  Toast,
  trash,
  useNavigation,
} from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { lstat, stat } from "node:fs/promises";
import { basename, dirname } from "node:path";
import { useState } from "react";
import { openAtLine, saveNextTo } from "../../lib/actions/dev-flows";
import { recordOperation } from "../../lib/actions/flows";
import { tildePath } from "../../lib/actions/paths";
import { runProcessTask } from "../../lib/actions/process-flows";
import { buildManifest } from "../../lib/dev/manifest";
import { showFailure } from "../../lib/feedback";
import { copyIntoExclusive, createFile } from "../../lib/filesystem/create";
import { extensionOf, splitName } from "../../lib/filesystem/names";
import { fingerprint } from "../../lib/filesystem/stat";
import { produceViaTemp } from "../../lib/filesystem/transfer";
import { setMode } from "../../lib/macos/metadata";
import type { OperationItem } from "../../lib/operations/types";
import { pdfText, redactPdf } from "../../lib/pdf/kit";
import type { Preferences } from "../../lib/prefs";
import { inspectPrivacy, type PrivacyReport } from "../../lib/security/inspect";
import {
  describeMode,
  modeString,
  octal,
  PERMISSION_PRESETS,
  type PermissionPreset,
  planPermissions,
} from "../../lib/security/permissions";
import { sanitizeInto } from "../../lib/security/sanitize";
import { readSmallText, redactText, scanPaths, scanText } from "../../lib/security/secrets";
import { inspectSignature } from "../../lib/security/signature";
import { createEncryptedImage, openEncryptedImage } from "../../lib/security/vault";

const name = (p: string) => basename(p);
const labelFor = (paths: string[]) => (paths.length === 1 ? splitName(name(paths[0])).base : `${paths.length} items`);
const SEVERITY_COLOR = { high: Color.Red, medium: Color.Orange, low: Color.SecondaryText } as const;

function PasswordFields({ error, onChange }: { error?: string; onChange: () => void }) {
  return (
    <>
      <Form.PasswordField
        placeholder="Password"
        id="password"
        title="Password"
        error={error}
        onChange={onChange}
        info="At least 8 characters"
      />
      <Form.PasswordField placeholder="Same password again" id="confirm" title="Confirm Password" />
    </>
  );
}

function checkPasswords(v: { password?: string; confirm?: string }): string | undefined {
  if (!v.password || v.password.length < 8) return "Use at least 8 characters";
  if (v.password !== v.confirm) return "The passwords don't match";
  return undefined;
}

export function EncryptForm({ paths, prefs }: { paths: string[]; prefs: Preferences }) {
  const { pop } = useNavigation();
  const [error, setError] = useState<string>();
  async function submit(v: { name: string; password: string; confirm: string }) {
    const problem = checkPasswords(v);
    if (problem) return setError(problem);
    const done = await runProcessTask("Encrypt", prefs, (ctx) => createEncryptedImage(paths, v.password, ctx, v.name));
    if (done.length > 0) pop();
  }
  return (
    <Form
      navigationTitle="Encrypt to Disk Image"
      actions={
        <ActionPanel>
          <Action.SubmitForm title="Encrypt" icon={Icon.Lock} onSubmit={submit} />
        </ActionPanel>
      }
    >
      <Form.Description title="Items" text={paths.length === 1 ? name(paths[0]) : `${paths.length} items`} />
      <Form.TextField placeholder="Name" id="name" title="Name" defaultValue={labelFor(paths)} />
      <PasswordFields error={error} onChange={() => setError(undefined)} />
      <Form.Description text="Creates an AES-256 encrypted disk image (.dmg) that opens on any Mac with the password. The originals stay as they are. FileKit never stores or logs the password, and it can't be recovered." />
    </Form>
  );
}

export function OpenImageForm({ path, prefs }: { path: string; prefs: Preferences }) {
  const { pop } = useNavigation();
  async function submit(v: { password: string }) {
    const done = await runProcessTask("Open disk image", prefs, (ctx) => openEncryptedImage(path, v.password, ctx));
    if (done.length > 0) pop();
  }
  return (
    <Form
      navigationTitle="Open Encrypted Disk Image"
      actions={
        <ActionPanel>
          <Action.SubmitForm title="Open" icon={Icon.LockUnlocked} onSubmit={submit} />
        </ActionPanel>
      }
    >
      <Form.Description title="Disk Image" text={name(path)} />
      <Form.PasswordField placeholder="Password" id="password" title="Password" autoFocus />
      <Form.Description text="Copies the contents into a new folder next to the image, then ejects it. Nothing is left mounted." />
    </Form>
  );
}

export function PrivacyReportView({ paths, prefs }: { paths: string[]; prefs: Preferences }) {
  const { data, isLoading } = usePromise(async () => {
    const files: string[] = [];
    for (const p of paths) if (!(await stat(p)).isDirectory()) files.push(p);
    const reports: PrivacyReport[] = [];
    for (const f of files.slice(0, 300)) reports.push(await inspectPrivacy(f));
    return reports;
  });
  const withFindings = (data ?? []).filter((r) => r.findings.length > 0);
  const text = withFindings
    .map((r) => `${name(r.path)}\n${r.findings.map((f) => `  ${f.label}: ${f.value}`).join("\n")}`)
    .join("\n\n");
  return (
    <List searchBarPlaceholder="Search findings…" isLoading={isLoading} navigationTitle="Privacy Report">
      <List.EmptyView
        icon={{ source: Icon.CheckCircle, tintColor: Color.Green }}
        title="Nothing personal found"
        description="No location, device, author or download details in these files."
      />
      {withFindings.map((r) => (
        <List.Section key={r.path} title={name(r.path)} subtitle={tildePath(dirname(r.path))}>
          {r.findings.map((f, i) => (
            <List.Item
              key={`${f.label}-${i}`}
              title={f.label}
              subtitle={f.value}
              icon={{
                source:
                  f.kind === "location"
                    ? Icon.Pin
                    : f.kind === "person"
                      ? Icon.Person
                      : f.kind === "device"
                        ? Icon.Camera
                        : f.kind === "origin"
                          ? Icon.Globe
                          : Icon.Info,
                tintColor: SEVERITY_COLOR[f.severity],
              }}
              accessories={[f.removable ? { tag: { value: "Removable", color: Color.Green } } : { tag: "Kept" }]}
              actions={
                <ActionPanel>
                  <Action.Push
                    title="Remove Metadata (Copies)…"
                    icon={Icon.Eraser}
                    target={<RemoveMetadataForm paths={paths} prefs={prefs} />}
                  />
                  <Action.CopyToClipboard title="Copy Report" content={text} />
                  <Action.ShowInFinder path={r.path} />
                </ActionPanel>
              }
            />
          ))}
        </List.Section>
      ))}
    </List>
  );
}

export function RemoveMetadataForm({ paths, prefs }: { paths: string[]; prefs: Preferences }) {
  const { pop } = useNavigation();
  async function submit(v: { name: string }) {
    const done = await runProcessTask("Remove metadata", prefs, (ctx) =>
      produceViaTemp(
        dirname(paths[0]),
        v.name.trim() || `${labelFor(paths)} (clean)`,
        async (folder) => {
          await sanitizeInto(paths, folder, { signal: ctx.signal, quality: prefs.quality / 100 });
        },
        ctx.handlers,
        true,
      ),
    );
    if (done.length > 0) pop();
  }
  return (
    <Form
      navigationTitle="Remove Metadata"
      actions={
        <ActionPanel>
          <Action.SubmitForm title="Create Clean Copies" icon={Icon.Eraser} onSubmit={submit} />
        </ActionPanel>
      }
    >
      <Form.TextField placeholder="Name" id="name" title="Folder" defaultValue={`${labelFor(paths)} (clean)`} />
      <Form.Description text="Clean copies go into a new folder: photos lose location, camera and date details; PDFs lose author, title and keywords; every file loses its download source, quarantine flag, tags and Finder comments. The originals aren't changed." />
    </Form>
  );
}

export function SecretsView({
  paths,
  personal = false,
  prefs,
}: {
  paths: string[];
  personal?: boolean;
  prefs: Preferences;
}) {
  const [count, setCount] = useState(0);
  const { data, isLoading } = usePromise(
    (p: string[], pd: boolean) => scanPaths(p, { personal: pd, onProgress: setCount }),
    [paths, personal],
  );
  const files = data?.files ?? [];
  const total = files.reduce((n, f) => n + f.findings.length, 0);
  return (
    <List
      isLoading={isLoading}
      navigationTitle="Scan for Secrets"
      searchBarPlaceholder={
        isLoading
          ? `Scanning… ${count} files`
          : `${total} findings in ${files.length} files · ${data?.scanned ?? 0} files scanned`
      }
    >
      <List.EmptyView
        icon={{ source: Icon.CheckCircle, tintColor: Color.Green }}
        title={isLoading ? "Scanning…" : "No secrets found"}
        description="This finds common key and token formats and random-looking values assigned to names like KEY or TOKEN. It's a safety net, not a guarantee."
      />
      {files.map((f) => (
        <List.Section key={f.path} title={name(f.path)} subtitle={tildePath(dirname(f.path))}>
          {f.findings.map((x, i) => (
            <List.Item
              key={`${x.start}-${i}`}
              title={x.label}
              subtitle={x.preview}
              icon={{ source: Icon.Key, tintColor: SEVERITY_COLOR[x.severity] }}
              accessories={[{ text: `line ${x.line}` }]}
              actions={
                <ActionPanel>
                  <Action
                    title="Open at Line"
                    icon={Icon.Code}
                    onAction={() => openAtLine(f.path, x.line, x.column, prefs).catch(showFailure)}
                  />
                  <Action.ShowInFinder path={f.path} />
                  <Action.CopyToClipboard title="Copy Masked Line" content={x.preview} />
                </ActionPanel>
              }
            />
          ))}
        </List.Section>
      ))}
    </List>
  );
}

export function RedactForm({ paths, prefs }: { paths: string[]; prefs: Preferences }) {
  const { pop } = useNavigation();
  async function submit(v: { terms: string; detected: boolean }) {
    const terms = v.terms
      .split(/[\n,]/)
      .map((t) => t.trim())
      .filter(Boolean);
    const done = await runProcessTask("Redact", prefs, async (ctx) => {
      const results = [];
      for (const path of paths) {
        if (extensionOf(name(path)) === "pdf") {
          const text = v.detected ? (await pdfText(path, ctx)).join("\n") : "";
          const detected = v.detected ? scanText(text, { personal: true }).map((f) => text.slice(f.start, f.end)) : [];
          results.push((await redactPdf(path, [...terms, ...detected], ctx)).result);
          continue;
        }
        const text = await readSmallText(path, 20 * 1024 * 1024);
        if (text === undefined) continue;
        const r = redactText(text, { auto: v.detected, personal: v.detected, terms });
        const { base, ext } = splitName(name(path));
        results.push(
          await createFile({ dir: dirname(path), name: `${base} (redacted)${ext}`, content: r.text }, ctx.handlers),
        );
      }
      return results;
    });
    if (done.length > 0) pop();
  }
  return (
    <Form
      navigationTitle="Redact"
      actions={
        <ActionPanel>
          <Action.SubmitForm title="Create Redacted Copies" icon={Icon.EyeDisabled} onSubmit={submit} />
        </ActionPanel>
      }
    >
      <Form.TextArea
        id="terms"
        title="Also Hide"
        placeholder={"Project Falcon\nJane Doe"}
        info="One per line or comma separated. Case doesn't matter."
      />
      <Form.Checkbox
        id="detected"
        label="Hide detected secrets, emails, card numbers, IBANs and phone numbers"
        defaultValue={true}
      />
      <Form.Description text="Text files get [REDACTED] in place of each match. PDFs get black boxes and every page becomes an image, so the hidden text can't be selected, searched or copied. Originals aren't changed; check the copies before sharing." />
    </Form>
  );
}

export function PermissionsView({ paths, prefs }: { paths: string[]; prefs: Preferences }) {
  const { data, isLoading, revalidate } = usePromise(async () =>
    Promise.all(
      paths.map(async (p) => {
        const s = await lstat(p);
        return { path: p, mode: s.mode & 0o7777, isDir: s.isDirectory(), isLink: s.isSymbolicLink() };
      }),
    ),
  );
  async function apply(preset: PermissionPreset) {
    try {
      const plan = (await planPermissions(paths, preset)).filter((p) => p.from !== p.to);
      if (plan.length === 0) {
        await showToast({ style: Toast.Style.Success, title: "Nothing to change" });
        return;
      }
      const label = PERMISSION_PRESETS.find((x) => x.id === preset)?.label ?? preset;
      if (
        !(await confirmAlert({
          title: `${label}: change ${plan.length === 1 ? name(plan[0].path) : `${plan.length} items`}?`,
          message: plan
            .slice(0, 6)
            .map((p) => `${name(p.path)}: ${octal(p.from)} → ${octal(p.to)}`)
            .join("\n"),
          primaryAction: { title: "Change Permissions", style: Alert.ActionStyle.Destructive },
        }))
      )
        return;
      const items: OperationItem[] = [];
      for (const p of plan) {
        await setMode(p.path, p.to);
        const print = await fingerprint(p.path);
        if (print) items.push({ path: p.path, fingerprint: print, previous: { mode: p.from } });
      }
      await recordOperation(prefs, "metadata", `Permissions: ${label}`, items);
      await showToast({
        style: Toast.Style.Success,
        title: `Changed ${items.length}`,
        message: "Undo restores the previous permissions",
      });
      revalidate();
    } catch (e) {
      await showFailure(e, "Couldn't change permissions");
    }
  }
  return (
    <List searchBarPlaceholder="Search permissions…" isLoading={isLoading} navigationTitle="Permissions">
      {(data ?? []).map((i) => (
        <List.Item
          key={i.path}
          title={name(i.path)}
          subtitle={i.isLink ? "Symbolic link" : describeMode(i.mode, i.isDir)}
          icon={{ fileIcon: i.path }}
          accessories={[{ tag: modeString(i.mode, i.isDir) }, { text: octal(i.mode) }]}
          actions={
            <ActionPanel>
              <ActionPanel.Section title="Change">
                {PERMISSION_PRESETS.map((p) => (
                  <Action
                    key={p.id}
                    title={p.label}
                    icon={p.id === "private" ? Icon.Lock : Icon.Key}
                    onAction={() => apply(p.id)}
                  />
                ))}
              </ActionPanel.Section>
              <Action.CopyToClipboard
                title="Copy Mode"
                content={octal(i.mode)}
                shortcut={Keyboard.Shortcut.Common.Copy}
              />
            </ActionPanel>
          }
        />
      ))}
    </List>
  );
}

export function SignatureView({ path }: { path: string }) {
  const { data, isLoading, error } = usePromise(() => inspectSignature(path), [], { onError: () => undefined });
  const md = error
    ? `## Couldn't check\n\n${error.message}`
    : data
      ? `## ${name(path)}\n\n${data.signed ? "✅ **Signed**" : "⚠️ **Not signed**"}${
          data.gatekeeper ? ` · Gatekeeper: **${data.gatekeeper}**` : ""
        }${data.notarized ? " · Notarized" : ""}\n\n${data.authority.length ? `### Signed by\n\n${data.authority.map((a) => `- ${a}`).join("\n")}` : ""}\n\n\`\`\`\n${data.detail.slice(0, 3000)}\n\`\`\``
      : "";
  return (
    <Detail
      isLoading={isLoading}
      navigationTitle="Code Signature"
      markdown={md}
      metadata={
        data ? (
          <Detail.Metadata>
            <Detail.Metadata.Label title="Signed" text={data.signed ? "Yes" : "No"} />
            {data.identifier && <Detail.Metadata.Label title="Identifier" text={data.identifier} />}
            {data.teamId && <Detail.Metadata.Label title="Team" text={data.teamId} />}
            {data.gatekeeper && <Detail.Metadata.Label title="Gatekeeper" text={data.gatekeeper} />}
            {data.source && <Detail.Metadata.Label title="Source" text={data.source} />}
          </Detail.Metadata>
        ) : undefined
      }
    />
  );
}

interface ShareStep {
  title: string;
  ok: boolean;
  detail: string;
}

/** Inspect → sanitize → verify → encrypt → checksum, producing something safe to send. */
export function SecureShareForm({ paths, prefs }: { paths: string[]; prefs: Preferences }) {
  const { push } = useNavigation();
  const [encrypt, setEncrypt] = useState(true);
  const [error, setError] = useState<string>();
  async function submit(v: {
    name: string;
    sanitize: boolean;
    scan: boolean;
    checksum: boolean;
    password?: string;
    confirm?: string;
    override: boolean;
  }) {
    if (encrypt) {
      const problem = checkPasswords(v);
      if (problem) return setError(problem);
    }
    const label = v.name.trim() || `${labelFor(paths)} (to share)`;
    const steps: ShareStep[] = [];
    let blocked = false;
    const outputs = await runProcessTask("Secure share", prefs, async (ctx) => {
      if (v.scan) {
        const { files } = await scanPaths(paths, { signal: ctx.signal });
        const n = files.reduce((a, f) => a + f.findings.length, 0);
        steps.push({
          title: "Scan for secrets",
          ok: n === 0,
          detail: n === 0 ? "Nothing found" : `${n} possible secrets in ${files.length} files`,
        });
        if (n > 0 && !v.override) {
          blocked = true;
          return [];
        }
      }
      const folder = await produceViaTemp(
        dirname(paths[0]),
        label,
        async (dir) => {
          if (v.sanitize) {
            const items = await sanitizeInto(paths, dir, { signal: ctx.signal, quality: prefs.quality / 100 });
            steps.push({ title: "Remove metadata", ok: true, detail: `${items.length} files cleaned` });
            const left: string[] = [];
            for (const i of items.slice(0, 300)) {
              const r = await inspectPrivacy(i.output);
              if (r.findings.length) left.push(`${name(i.output)}: ${r.findings.map((f) => f.label).join(", ")}`);
            }
            steps.push({
              title: "Verify",
              ok: left.length === 0,
              detail: left.length ? `Still present: ${left.slice(0, 3).join("; ")}` : "No personal details left",
            });
          } else {
            for (const p of paths) {
              await copyIntoExclusive(p, (await stat(p)).isDirectory(), dir, name(p), ctx.handlers);
            }
            steps.push({ title: "Copy", ok: true, detail: "Copied without changes" });
          }
          if (v.checksum) {
            const manifest = await buildManifest(dir, [dir], ctx.signal);
            await createFile({ dir, name: "SHA256SUMS", content: manifest }, ctx.handlers);
            steps.push({
              title: "Checksums",
              ok: true,
              detail: `SHA256SUMS for ${manifest.trim().split("\n").length} files`,
            });
          }
        },
        ctx.handlers,
        true,
      );
      if (folder.status !== "created") return [folder];
      if (!encrypt || !v.password) return [folder];
      const image = await createEncryptedImage([folder.path], v.password, ctx, label);
      await trash(folder.path);
      steps.push({ title: "Encrypt", ok: true, detail: "AES-256 disk image; send the password separately" });
      return [image];
    });
    if (blocked) {
      await showToast({
        style: Toast.Style.Failure,
        title: "Stopped: possible secrets found",
        message: "Review them, or tick Share Anyway",
      });
      push(<SecretsView paths={paths} prefs={prefs} />);
      return;
    }
    if (outputs.length > 0) push(<ShareResult steps={steps} output={outputs[0]} />);
  }
  return (
    <Form
      navigationTitle="Secure Share"
      actions={
        <ActionPanel>
          <Action.SubmitForm title="Prepare for Sharing" icon={Icon.Shield} onSubmit={submit} />
        </ActionPanel>
      }
    >
      <Form.Description title="Items" text={paths.length === 1 ? name(paths[0]) : `${paths.length} items`} />
      <Form.TextField placeholder="Name" id="name" title="Name" defaultValue={`${labelFor(paths)} (to share)`} />
      <Form.Checkbox id="scan" title="Steps" label="Scan for secrets first" defaultValue={true} />
      <Form.Checkbox id="override" label="Share anyway if secrets are found" defaultValue={false} />
      <Form.Checkbox id="sanitize" label="Remove metadata and verify" defaultValue={true} />
      <Form.Checkbox id="checksum" label="Add a SHA256SUMS file" defaultValue={true} />
      <Form.Checkbox id="encrypt" label="Encrypt with a password" value={encrypt} onChange={setEncrypt} />
      {encrypt && <PasswordFields error={error} onChange={() => setError(undefined)} />}
      <Form.Description text="Works on copies; the originals stay as they are." />
    </Form>
  );
}

function ShareResult({ steps, output }: { steps: ShareStep[]; output: string }) {
  const md = `## Ready to share\n\n${steps.map((s) => `${s.ok ? "✅" : "⚠️"} **${s.title}**: ${s.detail}`).join("\n\n")}\n\n\`${tildePath(output)}\``;
  return (
    <Detail
      navigationTitle="Secure Share"
      markdown={md}
      actions={
        <ActionPanel>
          <Action.ShowInFinder path={output} />
          <Action.CopyToClipboard title="Copy Path" content={output} />
        </ActionPanel>
      }
    />
  );
}

export async function redactCopyOfText(path: string, prefs: Preferences) {
  const text = await readSmallText(path, 20 * 1024 * 1024);
  if (text === undefined) throw new Error(`${name(path)} isn't a text file`);
  const { base, ext } = splitName(name(path));
  return saveNextTo(path, `${base} (redacted)${ext}`, redactText(text).text, prefs);
}
