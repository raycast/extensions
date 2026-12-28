import { Action, ActionPanel, Icon, List } from "@raycast/api";
import { useCachedPromise } from "@raycast/utils";
import { useState } from "react";
import { type Requirements, getRequirements, listForms, searchForms, startsWithWords } from "./api";
import { CheckFile } from "./check-file";

export default function SearchPhotoSizes() {
  const [typed, setTyped] = useState("");
  const [selected, setSelected] = useState<string | null>(null);
  const all = useCachedPromise(listForms);
  const starts = (all.data ?? []).filter((form) => startsWithWords(form.name, typed));
  // Names first; the server also knows other words for a form, such as "DS-160" for the US visa.
  const needServer = !!all.data && !starts.length && typed.trim().length > 1;
  const found = useCachedPromise(searchForms, [typed.trim()], { execute: needServer });
  const forms = needServer ? (found.data ?? []) : starts;
  const details = useCachedPromise(getRequirements, [selected ?? ""], { execute: !!selected });
  const listError = all.error ?? (needServer ? found.error : undefined);

  return (
    <List
      isLoading={all.isLoading || found.isLoading || details.isLoading}
      isShowingDetail={forms.length > 0}
      searchBarPlaceholder="Search exams, visas, and ID forms"
      filtering={false}
      onSearchTextChange={setTyped}
      onSelectionChange={setSelected}
      throttle
    >
      {listError ? (
        <List.EmptyView
          icon={Icon.Warning}
          title="Could Not Load Forms"
          description={listError.message}
          actions={
            <ActionPanel>
              <Action
                title="Try Again"
                icon={Icon.ArrowClockwise}
                onAction={() => (all.error ? all.revalidate() : found.revalidate())}
              />
            </ActionPanel>
          }
        />
      ) : (
        <List.EmptyView
          icon={Icon.MagnifyingGlass}
          title="No Matching Form"
          description="Try the exam or country name."
        />
      )}
      {forms.map((form) => {
        const r = details.data?.id === form.id ? details.data : undefined;
        const detailError = form.id === selected ? details.error : undefined;
        return (
          <List.Item
            key={form.id}
            id={form.id}
            title={form.name}
            detail={
              <List.Item.Detail
                isLoading={!r && !detailError}
                markdown={
                  r ? describe(r) : detailError ? `# Could Not Load This Form\n\n${detailError.message}` : undefined
                }
              />
            }
            actions={
              detailError ? (
                <ActionPanel>
                  <Action title="Try Again" icon={Icon.ArrowClockwise} onAction={details.revalidate} />
                </ActionPanel>
              ) : (
                r && (
                  <ActionPanel>
                    {r.uploads.some((u) => !u.taken_live) && (
                      <Action.Push title="Check a File" icon={Icon.CheckCircle} target={<CheckFile form={r} />} />
                    )}
                    <Action.OpenInBrowser title="Resize in Browser" icon={Icon.Globe} url={r.free_resizer} />
                    <Action.CopyToClipboard
                      title="Copy Sizes"
                      icon={Icon.Clipboard}
                      content={r.uploads.map((u) => `${u.name}: ${u.rule}`).join("\n")}
                    />
                  </ActionPanel>
                )
              )
            }
          />
        );
      })}
    </List>
  );
}

function describe(r: Requirements): string {
  return [
    `# ${r.name}`,
    ...r.uploads.map((u) => `## ${u.name}\n\n${u.rule}${u.note ? `\n\n${u.note}` : ""}`),
    "---",
    `*${r.source} Last checked ${r.last_checked}.*`,
  ].join("\n\n");
}
