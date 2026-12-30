import { Action, ActionPanel, Detail, Keyboard } from "@raycast/api";
import { useFetch } from "@raycast/utils";
import { CATEGORIES, pageUrl, PRICING, shortUrl, toolUrl, websiteUrl, type MatchedPage, type Tool } from "./api";

export function ToolDetail({ id, name, page }: { id: number; name: string; page: MatchedPage | null }) {
  const { data, isLoading, error } = useFetch<{ tool: Tool }>(toolUrl(id), {
    failureToastOptions: { title: "Could not load the details" },
  });
  const tool = data?.tool;
  const website = tool && websiteUrl(tool.website_url);
  const image = tool?.og_image_link
    ? `![](${tool.og_image_link.replace(/[ ()]/g, (c) => `%${c.charCodeAt(0).toString(16)}`)})\n\n`
    : "";
  const body = tool ? `${tool.extended_description}\n\n${image}` : error ? "The details could not be loaded." : "";

  return (
    <Detail
      isLoading={isLoading}
      navigationTitle={name}
      markdown={`# ${name}\n\n${body}`}
      metadata={
        tool &&
        website && (
          <Detail.Metadata>
            <Detail.Metadata.Label title="Pricing" text={PRICING[tool.pricing] ?? tool.pricing} />
            {tool.category && (
              <Detail.Metadata.Label title="Category" text={CATEGORIES[tool.category]?.title ?? tool.category} />
            )}
            {page && <Detail.Metadata.Link title="Matching Page" text={shortUrl(page.url)} target={page.url} />}
            <Detail.Metadata.Link title="Website" text={new URL(website).hostname} target={website} />
          </Detail.Metadata>
        )
      }
      actions={
        <ActionPanel>
          {page && <Action.OpenInBrowser title="Open Matching Page" url={page.url} />}
          {website && <Action.OpenInBrowser title="Open Website" url={website} />}
          <Action.OpenInBrowser title="Open in Design Index" url={pageUrl(id, name)} />
          {website && (
            <Action.CopyToClipboard
              title="Copy Website Link"
              content={website}
              shortcut={Keyboard.Shortcut.Common.Copy}
            />
          )}
        </ActionPanel>
      }
    />
  );
}
