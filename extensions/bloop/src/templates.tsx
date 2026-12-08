import { Action, ActionPanel, Icon, Keyboard, List } from "@raycast/api";
import { useCachedPromise } from "@raycast/utils";
import { useState } from "react";
import { ComposeForm } from "./components/ComposeForm";
import { needsSetup, SetupNeeded, toastUnlessSetup } from "./components/SetupNeeded";
import * as bloop from "./lib/bloop";
import { asText, inline, longWhen, shortWhen } from "./lib/format";
import type { Template } from "./lib/types";

/** Your Bloop templates, each previewed, and one keystroke from a new email. */
export default function Templates() {
  const [selected, setSelected] = useState<string | null>(null);
  const { data, isLoading, error, revalidate } = useCachedPromise(bloop.listTemplates, [], {
    keepPreviousData: true,
    onError: toastUnlessSetup("Couldn't load templates", () => revalidate()),
  });
  // The whole text of the one you're looking at; the list only has the start of each.
  const { data: full, isLoading: loadingFull } = useCachedPromise(bloop.getTemplate, [selected ?? ""], {
    execute: !!selected,
    onError: () => undefined,
  });

  // Setup problems, and a failure with nothing to show, get a screen of their own rather than an empty list.
  if (needsSetup(error) || (error && !data)) {
    return <SetupNeeded error={error} onRetry={revalidate} title="Couldn't load templates" />;
  }

  const templates = data?.templates ?? [];
  const fields = data?.fields ?? [];

  return (
    <List
      isLoading={isLoading || loadingFull}
      isShowingDetail={templates.length > 0}
      searchBarPlaceholder="Filter templates…"
      onSelectionChange={setSelected}
    >
      <List.EmptyView
        icon={Icon.Document}
        title="No templates yet"
        description="Make one in Bloop.email: write an email, then choose Save as Template."
        actions={
          <ActionPanel>
            <Action title="Open Bloop.email" icon={Icon.AppWindow} onAction={bloop.openBloop} />
          </ActionPanel>
        }
      />
      {templates.map((template) => {
        const body = full && full.template_id === template.template_id ? full.body : template.preview;
        return (
          <List.Item
            key={template.template_id}
            id={template.template_id}
            icon={Icon.Document}
            title={template.name}
            keywords={[template.subject, ...template.to]}
            accessories={
              template.last_used
                ? [{ text: shortWhen(template.last_used), tooltip: `Last used ${longWhen(template.last_used)}` }]
                : []
            }
            detail={
              <List.Item.Detail
                markdown={`## ${inline(template.subject || template.name)}\n\n${asText(body)}`}
                metadata={<TemplateMetadata template={template} fields={fields} />}
              />
            }
            actions={
              <ActionPanel title={template.name}>
                <Action.Push
                  title="Write Email from Template"
                  icon={Icon.Pencil}
                  target={
                    <ComposeForm
                      mode="new"
                      initial={{
                        template: template.template_id,
                        from: template.from,
                        to: template.to.join(", "),
                        cc: template.cc.join(", "),
                        bcc: template.bcc.join(", "),
                        subject: template.subject,
                      }}
                      onSent={revalidate}
                    />
                  }
                />
                {full && full.template_id === template.template_id && (
                  <Action.CopyToClipboard
                    title="Copy Text"
                    content={full.body}
                    shortcut={Keyboard.Shortcut.Common.Copy}
                  />
                )}
                <Action
                  title="Edit in Bloop"
                  icon={Icon.AppWindow}
                  shortcut={Keyboard.Shortcut.Common.Open}
                  onAction={bloop.openBloop}
                />
              </ActionPanel>
            }
          />
        );
      })}
    </List>
  );
}

function TemplateMetadata({
  template,
  fields,
}: {
  template: Template;
  fields: { field: string; filled_with: string }[];
}) {
  const used = fields.filter((field) => template.fields.includes(field.field));
  return (
    <List.Item.Detail.Metadata>
      {template.from && <List.Item.Detail.Metadata.Label title="From" text={template.from} />}
      {template.to.length > 0 && <List.Item.Detail.Metadata.Label title="To" text={template.to.join(", ")} />}
      {template.cc.length > 0 && <List.Item.Detail.Metadata.Label title="Cc" text={template.cc.join(", ")} />}
      {template.attachments.length > 0 && (
        <List.Item.Detail.Metadata.Label title="Attachments" text={template.attachments.join("\n")} />
      )}
      {used.length > 0 && (
        <>
          <List.Item.Detail.Metadata.Separator />
          {used.map((field) => (
            <List.Item.Detail.Metadata.Label key={field.field} title={field.field} text={field.filled_with} />
          ))}
        </>
      )}
    </List.Item.Detail.Metadata>
  );
}
