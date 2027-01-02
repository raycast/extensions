import { Detail } from "@raycast/api";
import { errorText, useMotif } from "../lib/cli";
import { frameworkName } from "../lib/frameworks";
import { imageMarkdown } from "../lib/images";
import { licenceStanding } from "../lib/licence";
import { plain } from "../lib/prompt";
import { LICENCE_COLORS } from "../lib/tile";
import type { Card, InspectResponse } from "../lib/types";
import { ComponentActions } from "./ComponentActions";
import { RetryAction } from "./EmptyState";

const { Label, Link, Separator, TagList } = Detail.Metadata;

/** One component in full: its clip, licence, dependencies and behaviour. */
export function ComponentDetail({ card, onChange }: { card: Card; onChange?: () => void }) {
  const { data, isLoading, error, revalidate } = useMotif<InspectResponse>(["inspect", card.id]);
  // The card fills the view until the details arrive.
  const current: Card = data
    ? { ...card, favourite: data.favourite, demoUrl: data.demoUrl, preview: data.preview, poster: data.poster }
    : card;

  return (
    <Detail
      isLoading={isLoading}
      navigationTitle={card.name}
      markdown={detailMarkdown(current, data, error)}
      metadata={
        <Detail.Metadata>
          <Label title="Library" text={card.library} />
          <TagList title="License">
            <TagList.Item text={card.license ?? "Unknown"} color={LICENCE_COLORS[licenceStanding(card)]} />
          </TagList>
          {data && <InspectMetadata data={data} />}
          <Separator />
          <Label title="ID" text={card.id} />
          {card.copies?.map((id, i) => (
            <Label key={id} title={i === 0 ? "Other Copies" : ""} text={id} />
          ))}
          {current.demoUrl && <Link title="Demo" target={current.demoUrl} text="Open" />}
          {current.upstreamUrl && <Link title="Upstream" target={current.upstreamUrl} text="Open" />}
        </Detail.Metadata>
      }
      actions={
        <ComponentActions
          card={current}
          within="details"
          before={error && <RetryAction onRetry={revalidate} />}
          onChange={() => {
            revalidate();
            onChange?.();
          }}
        />
      }
    />
  );
}

function detailMarkdown(card: Card, data?: InspectResponse, error?: Error): string {
  const restrictions = data?.license?.restrictions ?? [];
  return [
    imageMarkdown(card.preview ?? card.poster),
    `# ${plain(card.name)}${card.favourite ? " ★" : ""}`,
    plain(data?.description ?? card.description ?? ""),
    restrictions.length > 0 && `**License restrictions**\n\n${restrictions.map((r) => `- ${plain(r)}`).join("\n")}`,
    data && `> ${plain(data.licenseGuidance)}`,
    error && `**Could not load the details.** ${errorText(error)}`,
  ]
    .filter(Boolean)
    .join("\n\n");
}

function InspectMetadata({ data }: { data: InspectResponse }) {
  const runtime = data.dependencies.runtime.map((dependency) => dependency.name);
  const { registry } = data.dependencies;
  const engines = data.animation?.engines ?? [];
  const exported = data.api.exports.map(({ name }) => name);
  return (
    <>
      <Label title="Framework" text={`${frameworkName(data.framework.value) ?? "Unknown"} · ${data.language}`} />
      {data.styling.length > 0 && <Label title="Styling" text={data.styling.join(", ")} />}
      {engines.length > 0 && <Tags title="Animation" values={engines} />}
      <Label title="Dependencies" text={runtime.join(", ") || "None"} />
      {registry.length > 0 && <Label title="Registry Items" text={registry.join(", ")} />}
      {data.variants.length > 1 && <Label title="Variants" text={data.variants.map((v) => v.label).join(", ")} />}
      {exported.length > 0 && <Label title="Exports" text={exported.join(", ")} />}
      {data.tags.length > 0 && <Tags title="Behavior" values={data.tags.slice(0, 8).map((tag) => tag.value)} />}
    </>
  );
}

function Tags({ title, values }: { title: string; values: string[] }) {
  return (
    <TagList title={title}>
      {values.map((value) => (
        <TagList.Item key={value} text={value} />
      ))}
    </TagList>
  );
}
