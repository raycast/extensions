import {
  Action,
  ActionPanel,
  Alert,
  Cache,
  Detail,
  Icon,
  Toast,
  confirmAlert,
  getPreferenceValues,
  openExtensionPreferences,
  showToast,
  useNavigation,
} from "@raycast/api";
import { usePromise, showFailureToast } from "@raycast/utils";
import path from "node:path";
import { useRef } from "react";
import {
  buildInstallNotesSummary,
  normalizeNotes,
  type RaycastEntry,
  FEED_URL,
} from "./feed";
import { loadEntryDetail } from "./runtime";
import {
  buildMcpInstallPlan,
  installMcpServer,
  mcpServerExists,
  MCP_INSTALL_TARGETS,
  resolveMcpCli,
  type McpInstallTargetId,
} from "./mcp-installer";
import {
  preferredFirst,
  mcpDestination,
  skillRoot,
  skillTargets,
  type SkillTarget,
} from "./install-preferences";
import { canInstallSkill, prepareSkill, installSkill } from "./skill-installer";
import {
  claudeCategories,
  prepareLocalFile,
  saveLocalFile,
} from "./resource-installer";
type ResourceProps = {
  entry: RaycastEntry;
  cache: Cache;
  feedUrl: string;
  onVisit: () => void | Promise<void>;
};
async function installMcp(
  { entry, cache, feedUrl, onVisit }: ResourceProps,
  targetId: McpInstallTargetId,
) {
  const target = MCP_INSTALL_TARGETS.find(({ id }) => id === targetId);
  if (!target) return;
  const toast = await showToast({
    style: Toast.Style.Animated,
    title: `Preparing ${target.label} install`,
    message: entry.title,
  });
  try {
    const detail = await loadEntryDetail({
      entry,
      cache,
      feedUrl,
    });
    const plan = buildMcpInstallPlan(targetId, entry, detail);
    const destination = await mcpDestination(
      targetId,
      getPreferenceValues<Preferences>(),
    );
    const pathLabel =
      destination.cliPath ??
      destination.configPath ??
      "Automatic CLI detection";
    const warningSummary = plan.envPlaceholders.length
      ? `\n\nEnvironment placeholders: ${plan.envPlaceholders
          .slice(0, 4)
          .join(", ")}${plan.envPlaceholders.length > 4 ? ", ..." : ""}`
      : "";
    // Surface the entry's disclosed safety/privacy notes before the user
    // commits to writing config or running a server process. Prefer the
    // richer detail payload, but only when it has meaningful (non-blank)
    // notes — otherwise fall back to the compact list entry.
    const pickNotes = (primary?: string[], fallback?: string[]) =>
      normalizeNotes(primary).length ? primary : fallback;
    const notesSummary = buildInstallNotesSummary(
      pickNotes(detail.safetyNotes, entry.safetyNotes),
      pickNotes(detail.privacyNotes, entry.privacyNotes),
    );
    const configPreview = `\n\nServer to install:\n${plan.serverPreview}`;
    const installSummary =
      plan.installKind === "cli"
        ? `This will add a ${plan.scopeLabel}-scoped MCP server through the ${target.label} CLI.`
        : `This will update your ${plan.scopeLabel} ${target.label} MCP config and create a backup before replacing an existing server.`;
    const confirmed = await confirmAlert({
      title: `Install ${plan.name} in ${target.label}?`,
      message: `${installSummary}\n${pathLabel}${configPreview}${notesSummary}${warningSummary}`,
      primaryAction: { title: "Install" },
      dismissAction: { title: "Cancel" },
    });
    if (!confirmed) {
      toast.style = Toast.Style.Success;
      toast.title = "Install cancelled";
      toast.message = entry.title;
      return;
    }

    const cliPath =
      destination.cliPath ??
      (plan.installKind === "cli" &&
      (targetId === "claude-code" || targetId === "codex")
        ? await resolveMcpCli(targetId)
        : undefined);
    const exists = await mcpServerExists(plan, { ...destination, cliPath });
    let replaceExisting = false;
    if (exists && plan.installKind === "cli") {
      throw new Error(
        `${target.label} already has an MCP server with this name. Manage it in ${target.label}.`,
      );
    }
    if (exists) {
      replaceExisting = await confirmAlert({
        title: `Replace existing ${plan.name}?`,
        message: `${target.label} already has an MCP server with this name. Replace it with the HeyClaude config?`,
        primaryAction: {
          title: "Replace",
          style: Alert.ActionStyle.Destructive,
        },
        dismissAction: { title: "Cancel" },
      });
      if (!replaceExisting) {
        toast.style = Toast.Style.Success;
        toast.title = "Install cancelled";
        toast.message = `${plan.name} already exists`;
        return;
      }
    }

    await installMcpServer(plan, { ...destination, replaceExisting, cliPath });
    await onVisit();
    toast.style = Toast.Style.Success;
    toast.title = `Installed in ${target.label}`;
    toast.message = plan.name;
  } catch (error) {
    toast.style = Toast.Style.Failure;
    toast.title = `${target.label} install failed`;
    toast.message =
      error instanceof Error ? error.message : "Unknown install error";
  }
}

type PreviewProps = ResourceProps & {
  skill?: SkillTarget;
  reference?: boolean;
};

function literal(text: string) {
  const marker = "`".repeat(
    (text.match(/`+/g) ?? []).reduce(
      (max, ticks) => Math.max(max, ticks.length + 1),
      3,
    ),
  );
  return marker + "\n" + text + "\n" + marker;
}
async function preview({ entry, feedUrl, skill, reference }: PreviewProps) {
  const prefs = getPreferenceValues<Preferences>();
  if (skill) {
    const root = skillRoot(skill, prefs);
    const asset = await prepareSkill(entry, feedUrl);
    return {
      path: path.join(root, asset.slug),
      notice:
        "Verified SHA-256 · " +
        asset.files.size +
        " Markdown file(s). Your app can use these instructions automatically.",
      content: [...asset.files]
        .map(([name, text]) => "## " + name + "\n\n" + literal(text))
        .join("\n\n"),
      safety: asset.safetyNotes,
      privacy: asset.privacyNotes,
      save: async () => {
        await installSkill(root, asset);
      },
    };
  }
  const asset = await prepareLocalFile(entry, feedUrl, prefs, reference);
  return {
    path: asset.file,
    notice: asset.notice,
    safety: asset.safetyNotes,
    privacy: asset.privacyNotes,
    content:
      (asset.settings
        ? "## Project settings\n\n" +
          literal(asset.settings) +
          "\n\n" +
          literal(JSON.stringify(asset.patch, null, 2)) +
          "\n\n"
        : "") +
      "## " +
      (reference ? "Reference" : "File contents") +
      "\n\n" +
      literal(asset.text),
    save: () => saveLocalFile(asset),
  };
}

function PreferencesAction() {
  return (
    <Action
      title="Configure HeyClaude"
      icon={Icon.Gear}
      onAction={openExtensionPreferences}
    />
  );
}
function InstallPreview(props: PreviewProps) {
  const { data, error, isLoading, revalidate } = usePromise(
    () => preview(props),
    [],
    { onError: () => undefined },
  );
  const busy = useRef(false);
  const { pop } = useNavigation();
  const title = props.reference ? "Entry overview" : "Review installation";
  async function save() {
    if (!data || busy.current) return;
    busy.current = true;
    try {
      if (
        !props.reference &&
        !(await confirmAlert({
          title: "Install " + props.entry.title + "?",
          message: data.notice + "\n\n" + data.path,
          primaryAction: { title: "Install" },
          dismissAction: { title: "Cancel" },
        }))
      )
        return;
      await data.save();
      pop();
      await showToast({
        style: Toast.Style.Success,
        title: props.reference ? "Saved offline" : "Installation complete",
        message: data.path,
      });
      void props.onVisit();
    } catch (err) {
      await showFailureToast(err, { title: "Could not save resource" });
    } finally {
      busy.current = false;
    }
  }
  const markdown = data
    ? [
        "# " + title,
        data.notice,
        literal(data.path),
        ...(data.safety.length
          ? ["## Safety", literal(data.safety.join("\n"))]
          : []),
        ...(data.privacy.length
          ? ["## Privacy", literal(data.privacy.join("\n"))]
          : []),
        data.content,
      ].join("\n\n")
    : error
      ? literal(error.message)
      : "";
  return (
    <Detail
      navigationTitle={props.entry.title}
      isLoading={isLoading}
      markdown={markdown}
      actions={
        <ActionPanel>
          {data ? (
            <Action
              title={
                props.reference ? "Save Offline Copy" : "Confirm Installation"
              }
              icon={Icon.Download}
              onAction={save}
            />
          ) : null}
          <PreferencesAction />
          <Action
            title="Reload Preview"
            icon={Icon.ArrowClockwise}
            onAction={revalidate}
          />
        </ActionPanel>
      }
    />
  );
}

export function InstallActions(props: ResourceProps) {
  const { entry, feedUrl } = props;
  const { preferredApp } = getPreferenceValues<Preferences>();
  if (feedUrl !== FEED_URL) return null;
  const targets =
    entry.category === "mcp"
      ? preferredFirst(
          MCP_INSTALL_TARGETS.filter((t) =>
            entry.mcpInstallTargets?.includes(t.id),
          ),
          preferredApp,
        )
      : [];
  const choices = (
    <>
      {" "}
      {targets.map((target) => (
        <Action
          key={target.id}
          title={target.actionTitle}
          icon={Icon.Download}
          onAction={() => installMcp(props, target.id)}
        />
      ))}
      {canInstallSkill(entry, feedUrl)
        ? preferredFirst(skillTargets, preferredApp).map((target) => (
            <Action.Push
              key={target.id}
              title={"Review Skill for " + target.label}
              icon={Icon.Download}
              target={<InstallPreview {...props} skill={target.id} />}
            />
          ))
        : null}
    </>
  );
  const compatible = canInstallSkill(entry, feedUrl) ? skillTargets : targets;
  const choose =
    compatible.length > 1 &&
    !compatible.some((target) => target.id === preferredApp);
  return (
    <>
      {choose ? (
        <ActionPanel.Submenu title="Install in…" icon={Icon.Download}>
          {choices}
        </ActionPanel.Submenu>
      ) : (
        choices
      )}
      {claudeCategories.includes(entry.category) ? (
        <Action.Push
          title="Review for Claude Code"
          icon={Icon.Download}
          target={<InstallPreview {...props} />}
        />
      ) : null}
      <Action.Push
        title="Read Notes and Full Entry"
        icon={Icon.Book}
        target={<InstallPreview {...props} reference />}
      />
      <PreferencesAction />
    </>
  );
}
