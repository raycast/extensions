import { Action, ActionPanel, Color, Icon, Keyboard, List } from "@raycast/api";
import { getFavicon } from "@raycast/utils";
import { ReactNode } from "react";
import { LaunchForm } from "./launch-form";
import { WorkflowStagesList } from "./workflow-stages-list";
import { confirmAndLaunch } from "../common/launch";
import {
  JobTemplate,
  LaunchPrompts,
  UnifiedJobTemplate,
  WorkflowJobTemplate,
  jobWebUrl,
  launchTemplate,
  launchWorkflow,
  templateWebUrl,
  workflowJobWebUrl,
  workflowTemplateWebUrl,
} from "../common/awx";
import { statusColor, statusIcon } from "../common/format";

export interface TemplateRowProps {
  template: UnifiedJobTemplate;
  isFavourite: boolean;
  onToggleFavourite: () => void;
  onRefresh: () => void;
  /** Extra sections appended to the action panel, e.g. the type filter actions. */
  extraActions?: ReactNode;
}

/** One workflow or job template, with its launch, favourite and browse actions. */
export function TemplateRow(props: TemplateRowProps) {
  const t = props.template;
  return t.type === "workflow_job_template" ? (
    <WorkflowRow {...props} workflow={t} />
  ) : (
    <JobTemplateRow {...props} jobTemplate={t} />
  );
}

export function templateKey(t: { id: number; type: string }): string {
  return `${t.type}-${t.id}`;
}

function statusAccessory(status?: string): List.Item.Accessory | undefined {
  if (!status) return undefined;
  return {
    tag: { value: status, color: statusColor(status) },
    icon: { source: statusIcon(status), tintColor: statusColor(status) },
    tooltip: `Last run: ${status}`,
  };
}

function favouriteAccessory(isFavourite: boolean): List.Item.Accessory | undefined {
  return isFavourite ? { icon: { source: Icon.Star, tintColor: Color.Yellow }, tooltip: "Favourite" } : undefined;
}

function FavouriteAction({ isFavourite, onToggle }: { isFavourite: boolean; onToggle: () => void }) {
  return (
    <Action
      title={isFavourite ? "Remove from Favourites" : "Add to Favourites"}
      icon={isFavourite ? Icon.StarDisabled : Icon.Star}
      shortcut={Keyboard.Shortcut.Common.Pin}
      onAction={onToggle}
    />
  );
}

function BrowseActions({ name, url, onRefresh }: { name: string; url: string; onRefresh: () => void }) {
  return (
    <ActionPanel.Section>
      <Action.OpenInBrowser
        title="Open in AWX"
        url={url}
        icon={getFavicon(url, { fallback: Icon.Globe })}
        shortcut={Keyboard.Shortcut.Common.Open}
      />
      <Action.CopyToClipboard title="Copy Name" content={name} shortcut={Keyboard.Shortcut.Common.Copy} />
      <Action
        title="Refresh"
        icon={Icon.ArrowClockwise}
        shortcut={Keyboard.Shortcut.Common.Refresh}
        onAction={onRefresh}
      />
    </ActionPanel.Section>
  );
}

function WorkflowRow({
  workflow,
  isFavourite,
  onToggleFavourite,
  onRefresh,
  extraActions,
}: TemplateRowProps & { workflow: WorkflowJobTemplate }) {
  const accessories = [favouriteAccessory(isFavourite), statusAccessory(workflow.summary_fields?.last_job?.status)];

  const launch = (extraVars?: string, prompts?: LaunchPrompts) => launchWorkflow(workflow.id, extraVars, prompts);

  return (
    <List.Item
      icon={{ source: Icon.Layers, tintColor: Color.Purple }}
      title={workflow.name}
      accessories={accessories.filter((a): a is List.Item.Accessory => Boolean(a))}
      actions={
        <ActionPanel>
          <ActionPanel.Section>
            <Action.Push
              title="Launch with Variables…"
              icon={Icon.Pencil}
              target={
                <LaunchForm
                  name={workflow.name}
                  launch={launch}
                  jobUrl={workflowJobWebUrl}
                  template={{ kind: "workflow_job_templates", id: workflow.id }}
                />
              }
            />
            <Action.Push
              title="View Stages"
              icon={Icon.List}
              shortcut={{
                macOS: { modifiers: ["cmd"], key: "return" },
                Windows: { modifiers: ["ctrl"], key: "return" },
              }}
              target={<WorkflowStagesList workflow={workflow} />}
            />
            <Action
              title="Launch All Stages"
              icon={Icon.Rocket}
              onAction={() =>
                confirmAndLaunch({
                  name: workflow.name,
                  message: "This runs the entire workflow (all stages, in order).",
                  confirmTitle: "Launch Workflow",
                  launch: () => launch(),
                  jobUrl: workflowJobWebUrl,
                })
              }
            />
            <FavouriteAction isFavourite={isFavourite} onToggle={onToggleFavourite} />
          </ActionPanel.Section>
          <BrowseActions name={workflow.name} url={workflowTemplateWebUrl(workflow.id)} onRefresh={onRefresh} />
          {extraActions}
        </ActionPanel>
      }
    />
  );
}

function JobTemplateRow({
  jobTemplate,
  isFavourite,
  onToggleFavourite,
  onRefresh,
  extraActions,
}: TemplateRowProps & { jobTemplate: JobTemplate }) {
  const projectName = jobTemplate.summary_fields?.project?.name;
  const accessories = [
    favouriteAccessory(isFavourite),
    projectName ? { tag: projectName, icon: Icon.Folder } : undefined,
    statusAccessory(jobTemplate.summary_fields?.last_job?.status),
  ];

  const launch = (extraVars?: string, prompts?: LaunchPrompts) => launchTemplate(jobTemplate.id, extraVars, prompts);

  return (
    <List.Item
      icon={{ source: Icon.Terminal, tintColor: Color.Purple }}
      title={jobTemplate.name}
      keywords={projectName ? [projectName] : undefined}
      accessories={accessories.filter((a): a is List.Item.Accessory => Boolean(a))}
      actions={
        <ActionPanel>
          <ActionPanel.Section>
            <Action.Push
              title="Launch with Variables…"
              icon={Icon.Pencil}
              target={
                <LaunchForm
                  name={jobTemplate.name}
                  launch={launch}
                  jobUrl={jobWebUrl}
                  template={{ kind: "job_templates", id: jobTemplate.id }}
                />
              }
            />
            <Action
              title="Launch Template"
              icon={Icon.Rocket}
              shortcut={{
                macOS: { modifiers: ["cmd"], key: "return" },
                Windows: { modifiers: ["ctrl"], key: "return" },
              }}
              onAction={() =>
                confirmAndLaunch({
                  name: jobTemplate.name,
                  message: jobTemplate.description || undefined,
                  launch: () => launch(),
                  jobUrl: jobWebUrl,
                })
              }
            />
            <FavouriteAction isFavourite={isFavourite} onToggle={onToggleFavourite} />
          </ActionPanel.Section>
          <BrowseActions name={jobTemplate.name} url={templateWebUrl(jobTemplate.id)} onRefresh={onRefresh} />
          {extraActions}
        </ActionPanel>
      }
    />
  );
}
