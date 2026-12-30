import { Fragment } from "react";
import { Action, ActionPanel, Detail, Icon } from "@raycast/api";
import { useCachedPromise } from "@raycast/utils";
import { YcFailureDetail } from "./lib/empty-states";
import { companyUrl, fullName as joinName, plain, statusTag, userUrl } from "./lib/format";
import { logOutOfYc } from "./lib/logout";
import type { Me } from "./lib/types";
import { runYc } from "./lib/yc";
import { UpdateYcCli } from "./views/updater";

export default function Command() {
  const { data, isLoading, revalidate } = useCachedPromise(() => runYc<Me>(["me", "--json"]), [], {
    keepPreviousData: true,
  });

  if (!data) return <Detail isLoading={isLoading} markdown="" />;

  if (!data.ok) return <YcFailureDetail failure={data} onRetry={revalidate} root />;

  const me = data.data;
  const profileUrl = userUrl(me.id);
  const fullName = joinName(me.first_name, me.last_name);
  const companies = me.yc_companies ?? [];

  const markdown = `# ${plain(fullName)}\n\nLogged in to Bookface as **${plain(`@${me.hnid}`)}**.`;

  return (
    <Detail
      isLoading={isLoading}
      markdown={markdown}
      metadata={
        <Detail.Metadata>
          <Detail.Metadata.Label title="Name" text={fullName} />
          <Detail.Metadata.Label title="Username" text={`@${me.hnid}`} />
          {me.email ? <Detail.Metadata.Label title="Email" text={me.email} /> : null}
          <Detail.Metadata.Label title="User ID" text={String(me.id)} />
          {me.yc_staff ? <Detail.Metadata.Label title="Role" text="YC Staff" /> : null}
          {companies.length > 0 ? <Detail.Metadata.Separator /> : null}
          {companies.map((c) => (
            <Fragment key={c.id}>
              <Detail.Metadata.Link
                title={`${c.name} (${c.batch})`}
                target={companyUrl(c.id)}
                text="View on Bookface"
              />
              {/* status and current_founder arrived in yc 0.0.32; an older CLI omits them. */}
              {c.status || c.current_founder !== undefined ? (
                <Detail.Metadata.TagList title="Status">
                  {c.status ? <Detail.Metadata.TagList.Item {...statusTag(c.status)} /> : null}
                  {c.current_founder !== undefined ? (
                    <Detail.Metadata.TagList.Item text={c.current_founder ? "Current Founder" : "Former Founder"} />
                  ) : null}
                </Detail.Metadata.TagList>
              ) : null}
            </Fragment>
          ))}
          <Detail.Metadata.Separator />
          <Detail.Metadata.Link title="Profile" target={profileUrl} text="View on Bookface" />
        </Detail.Metadata>
      }
      actions={
        <ActionPanel>
          <Action.OpenInBrowser title="Open Profile in Browser" url={profileUrl} />
          <Action.CopyToClipboard title="Copy Username" content={me.hnid} />
          <Action.CopyToClipboard
            title="Copy Profile URL"
            content={profileUrl}
            shortcut={{ modifiers: ["cmd", "shift"], key: "." }}
          />
          <Action title="Reload" icon={Icon.ArrowClockwise} onAction={revalidate} />
          <Action.Push
            title="Update YC CLI"
            icon={Icon.Download}
            target={<UpdateYcCli />}
            shortcut={{ modifiers: ["cmd", "shift"], key: "u" }}
          />
          <ActionPanel.Section>
            <Action
              title="Log out of YC"
              icon={Icon.Logout}
              style={Action.Style.Destructive}
              onAction={async () => {
                if (await logOutOfYc()) revalidate();
              }}
            />
          </ActionPanel.Section>
        </ActionPanel>
      }
    />
  );
}
