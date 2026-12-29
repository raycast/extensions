import { Action, ActionPanel, Color, Icon, List, type Image, type LaunchProps } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { api } from "./lib/api";
import {
  addressBlock,
  destinationLabel,
  linkText,
  linkVerdict,
  sortSignals,
} from "./lib/link-check";
import { links } from "./lib/links";
import { plain } from "./lib/report";
import type { LinkCheck } from "./lib/types";
import { COPY_ALL, COPY_JSON, Failure, FLAG, OPEN, SIGNAL } from "./lib/ui";

const LEVELS: Record<LinkCheck["signals"][number]["level"], Image.ImageLike> = {
  danger: { source: Icon.XMarkCircle, tintColor: FLAG },
  warning: { source: Icon.ExclamationMark, tintColor: FLAG },
  info: { source: Icon.Info, tintColor: Color.SecondaryText },
  good: { source: Icon.CheckCircle, tintColor: SIGNAL },
};

export default function Command(props: LaunchProps<{ arguments: Arguments.CheckLink }>) {
  const url = (props.arguments.url || props.fallbackText || "").trim();
  const { data, error, isLoading, revalidate } = usePromise(api.link, [url], {
    onError: () => {},
  });
  const failed = error && !isLoading;
  return (
    <List
      isLoading={isLoading}
      isShowingDetail={Boolean(data) && !failed}
      searchBarPlaceholder="Filter signs"
    >
      {failed ? <Failure error={error} retry={revalidate} /> : data && <Signs check={data} />}
    </List>
  );
}

/** There's no action that opens the link itself: this is for links you aren't sure about. */
function Signs({ check }: { check: LinkCheck }) {
  const actions = (
    <ActionPanel>
      <Action.OpenInBrowser
        title="Open Full Check on Dotquad"
        url={links.link(check.url)}
        shortcut={OPEN}
      />
      <Action.CopyToClipboard title="Copy Real Address" content={check.final.url} />
      <ActionPanel.Section>
        <Action.CopyToClipboard
          title="Copy Check as Text"
          content={linkText(check)}
          shortcut={COPY_ALL}
        />
        <Action.CopyToClipboard
          title="Copy as JSON"
          content={JSON.stringify(check, null, 2)}
          shortcut={COPY_JSON}
        />
      </ActionPanel.Section>
    </ActionPanel>
  );
  const verdict = linkVerdict(check);
  const overview = [
    `## ${verdict.title}`,
    plain(verdict.detail),
    `**${destinationLabel(check)}**`,
    addressBlock(check.final.url),
  ];
  return (
    <>
      <List.Item
        icon={
          check.verdict === "no_warning_signs"
            ? { source: Icon.Info, tintColor: Color.SecondaryText }
            : LEVELS.warning
        }
        title={verdict.title}
        detail={<List.Item.Detail markdown={overview.join("\n\n")} />}
        actions={actions}
      />
      <List.Section title="What Dotquad Found">
        {sortSignals(check.signals).map((s) => (
          <List.Item
            key={s.id}
            icon={LEVELS[s.level]}
            title={s.title}
            detail={<List.Item.Detail markdown={`## ${plain(s.title)}\n\n${plain(s.detail)}`} />}
            actions={actions}
          />
        ))}
      </List.Section>
    </>
  );
}
