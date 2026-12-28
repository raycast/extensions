import { Action, ActionPanel, Color, Icon, List } from "@raycast/api";
import type { ReactElement, ReactNode } from "react";
import { BrowseOperations } from "./browse-operations";
import { BrowseSchema } from "./browse-schema";
import { CompareSchemas } from "./compare-schemas";
import { Insights } from "./insights";
import { Launches, SchemaChanges } from "./launches";
import { Proposals } from "./proposals";
import { variantQuicklink, type Destination } from "./result-link";
import { usePlatformList } from "./use-platform-list";
import { queryVariant, splitRef, studioUrl } from "./variant";
import { VariantOverview } from "./variant-overview";
import { VariantHeaders } from "./headers";
import { SchemaChecks } from "./schema-checks";

type VariantProps = {
  graphRef: string;
  variants: { name: string }[];
};

function VariantActions({
  graphRef,
  title,
  target,
  shortcut,
  children,
}: {
  graphRef: string;
  title: string;
  target: ReactElement;
  shortcut?: Destination;
  children?: ReactNode;
}) {
  return (
    <ActionPanel>
      <Action.Push title={title} icon={Icon.ArrowRight} target={target} />
      <Action.OpenInBrowser
        title="Open in Studio"
        url={studioUrl(graphRef)}
        shortcut={{ macOS: { modifiers: ["cmd"], key: "return" }, Windows: { modifiers: ["ctrl"], key: "return" } }}
      />
      <Action.OpenInBrowser
        title="Open in Explorer"
        icon={Icon.Terminal}
        url={studioUrl(graphRef, "explorer")}
        shortcut={{ modifiers: ["opt"], key: "return" }}
      />
      <Action.CopyToClipboard
        title="Copy Graph Ref"
        content={graphRef}
        shortcut={{ macOS: { modifiers: ["cmd"], key: "c" }, Windows: { modifiers: ["ctrl"], key: "c" } }}
      />
      {children}
      {shortcut && <Action.CreateQuicklink quicklink={variantQuicklink(graphRef, shortcut)} />}
    </ActionPanel>
  );
}

export function ExploreVariantActions({ children, ...props }: VariantProps & { children?: ReactNode }) {
  return (
    <VariantActions
      graphRef={props.graphRef}
      title="Explore Variant"
      shortcut="variant"
      target={<ExploreVariant {...props} navigationTitle={props.graphRef} />}
    >
      {children}
    </VariantActions>
  );
}

const VARIANT_SIBLINGS = /* GraphQL */ `
  query VariantSiblings($graphRef: ID!) {
    me {
      __typename
    }
    variant(ref: $graphRef) {
      __typename
      ... on InvalidRefFormat {
        message
      }
      ... on GraphVariant {
        graph {
          variants {
            name
          }
        }
      }
    }
  }
`;

async function loadVariants(graphRef: string) {
  const { graph } = await queryVariant<{ graph: Pick<VariantProps, "variants"> }>(VARIANT_SIBLINGS, graphRef);
  return graph.variants;
}

export function LinkedVariant({ graphRef }: { graphRef: string }) {
  const { data, errorView } = usePlatformList(loadVariants, [graphRef], "Couldn't open variant");
  if (errorView) return errorView;
  return data ? <ExploreVariant graphRef={graphRef} variants={data} /> : <List isLoading />;
}

function ExploreVariant({ graphRef, variants, navigationTitle }: VariantProps & { navigationTitle?: string }) {
  const { graphId, variant } = splitRef(graphRef);
  const sections = [
    {
      title: "Explore",
      items: [
        {
          title: "Browse Schema",
          subtitle: "Types, fields, and arguments",
          icon: Icon.Book,
          target: <BrowseSchema graphRef={graphRef} navigationTitle={graphRef} />,
        },
        {
          title: "Browse Deprecated Fields",
          subtitle: "Deprecation reasons, usage, and clients",
          icon: Icon.ExclamationMark,
          target: <BrowseSchema graphRef={graphRef} navigationTitle={graphRef} deprecatedOnly />,
        },
        {
          title: "Browse Operations",
          shortcut: "operations" as const,
          subtitle: "Saved operations and new requests",
          icon: Icon.Folder,
          keywords: ["collections", "saved", "run", "query", "mutation"],
          target: (
            <BrowseOperations
              graphRef={graphRef}
              navigationTitle={graphRef}
              explorerUrl={studioUrl(graphRef, "explorer")}
            />
          ),
        },
        {
          title: "Variant and Subgraphs",
          actionTitle: "View Variant and Subgraphs",
          subtitle: "README, federation, and contracts",
          icon: Icon.Layers,
          keywords: ["persisted queries"],
          target: <VariantOverview graphRef={graphRef} />,
        },
      ],
    },
    {
      title: "Schema Delivery",
      items: [
        {
          title: "Schema Checks",
          shortcut: "checks" as const,
          actionTitle: "View Schema Checks",
          subtitle: "Branch, commit, and task results",
          icon: Icon.CheckList,
          target: <SchemaChecks navigationTitle={graphRef} graphId={graphId} variantName={variant} />,
        },
        {
          title: "Launches",
          actionTitle: "View Launches",
          subtitle: "Builds and publications",
          icon: Icon.List,
          keywords: ["build", "publish"],
          target: <Launches graphRef={graphRef} />,
        },
        {
          title: "Schema Changelog",
          actionTitle: "View Schema Changelog",
          subtitle: "Changes in the latest publication",
          icon: Icon.Clock,
          target: <SchemaChanges graphRef={graphRef} />,
        },
        {
          title: "Compare Schemas",
          subtitle: "Differences between variants",
          icon: Icon.Switch,
          keywords: ["diff"],
          target: <CompareSchemas from={graphRef} variants={variants.map((v) => graphId + "@" + v.name)} />,
        },
        {
          title: "Proposals",
          actionTitle: "View Proposals",
          subtitle: "Reviews and revisions",
          icon: Icon.Document,
          target: <Proposals graphRef={graphRef} />,
        },
      ],
    },
    {
      title: "Insights",
      items: [
        {
          title: "Operation Insights",
          actionTitle: "View Operation Insights",
          subtitle: "Requests, errors, and latency by client",
          icon: Icon.BarChart,
          keywords: ["clients", "traffic"],
          target: <Insights graphRef={graphRef} />,
        },
        {
          title: "Subgraph Insights",
          actionTitle: "View Subgraph Insights",
          subtitle: "Fetches, errors, and latency",
          icon: Icon.BarChart,
          keywords: ["traffic"],
          target: <Insights graphRef={graphRef} report={{ type: "Subgraphs" }} />,
        },
      ],
    },
    {
      title: "Settings",
      items: [
        {
          title: "Manage Variant Headers",
          subtitle: "Headers for the variant's endpoint",
          icon: Icon.Gear,
          target: <VariantHeaders graphRef={graphRef} />,
        },
      ],
    },
  ];
  return (
    <List navigationTitle={navigationTitle} searchBarPlaceholder={`Explore ${graphRef}`}>
      <List.EmptyView
        title="No matching tools"
        icon={Icon.MagnifyingGlass}
        description="Try schema, checks, or insights."
      />
      {sections.map((section) => (
        <List.Section key={section.title} title={section.title}>
          {section.items.map(({ title, actionTitle, subtitle, icon, keywords, target, shortcut }) => (
            <List.Item
              key={title}
              title={title}
              subtitle={subtitle}
              icon={{ source: icon, tintColor: Color.SecondaryText }}
              keywords={[section.title, subtitle, ...(keywords ?? [])]}
              actions={
                <VariantActions graphRef={graphRef} title={actionTitle ?? title} target={target} shortcut={shortcut} />
              }
            />
          ))}
        </List.Section>
      ))}
    </List>
  );
}
