import { Action, ActionPanel, Icon, List } from "@raycast/api";
import { OperationTypeNode } from "graphql/language";
import { isIntrospectionType } from "graphql/type";
import {
  buildSchema,
  findBreakingChanges,
  findDangerousChanges,
  lexicographicSortSchema,
  printType,
} from "graphql/utilities";
import { codeBlock } from "./markdown";
import { usePlatformList } from "./use-platform-list";
import { publishedSchema } from "./variant";

export function CompareSchemas({ from, variants }: { from: string; variants: string[] }) {
  return (
    <List navigationTitle={`Compare from ${from}`} searchBarPlaceholder="Choose a target variant">
      <List.EmptyView title="No other matching variants" />
      {variants
        .filter((to) => to !== from)
        .map((to) => (
          <List.Item
            key={to}
            title={to}
            icon={Icon.Layers}
            actions={
              <ActionPanel>
                <Action.Push title="Compare Published Schemas" target={<Comparison from={from} to={to} />} />
              </ActionPanel>
            }
          />
        ))}
    </List>
  );
}

function definitions(document: string) {
  const schema = lexicographicSortSchema(buildSchema(document, { noLocation: true }));
  const types = new Map<string, string>();
  for (const type of Object.values(schema.getTypeMap())) {
    if (!isIntrospectionType(type)) types.set(type.name, printType(type));
  }
  return { schema, types };
}

async function compare(from: string, to: string) {
  const [a, b] = await Promise.all([publishedSchema(from), publishedSchema(to)]);
  if (!a || !b) throw new Error(`No published schema for ${!a ? from : to}.`);
  const before = definitions(a.document);
  const after = definitions(b.document);
  const roots = Object.values(OperationTypeNode).flatMap((operation) => {
    const previous = before.schema.getRootType(operation)?.name;
    const next = after.schema.getRootType(operation)?.name;
    return previous === next
      ? []
      : [{ description: `${operation}: ${previous ?? "Not present"} → ${next ?? "Not present"}` }];
  });
  const names = new Set([...before.types.keys(), ...after.types.keys()]);
  const changed = [...names].filter((name) => before.types.get(name) !== after.types.get(name));
  return {
    before: before.types,
    after: after.types,
    changed,
    roots,
    breaking: findBreakingChanges(before.schema, after.schema),
    dangerous: findDangerousChanges(before.schema, after.schema),
  };
}

function Comparison({ from, to }: { from: string; to: string }) {
  const { data, errorView, isLoading } = usePlatformList(compare, [from, to], "Couldn't compare schemas");
  if (errorView) return errorView;
  if (!data) return <List isLoading />;
  const groups = [
    { title: "Root operations", changes: data.roots },
    { title: "Breaking", changes: data.breaking },
    { title: "Dangerous", changes: data.dangerous },
  ];
  const hasChanges = data.changed.length > 0 || groups.some((group) => group.changes.length > 0);
  return (
    <List
      navigationTitle={`${from} → ${to}`}
      isLoading={isLoading}
      isShowingDetail={hasChanges}
      searchBarPlaceholder="Local comparison only · Search changes"
    >
      <List.EmptyView
        title={hasChanges ? "No matching changes" : "No root, type, or compatibility changes detected"}
        description="Local comparison, not a GraphOS check against traffic."
      />
      {groups.map((group) => (
        <List.Section key={group.title} title={group.title}>
          {group.changes.map((change, i) => (
            <List.Item
              key={i}
              title={change.description}
              icon={Icon.ExclamationMark}
              detail={<List.Item.Detail markdown={codeBlock(change.description)} />}
            />
          ))}
        </List.Section>
      ))}
      <List.Section title="Type definitions">
        {data.changed.map((name) => {
          const oldType = data.before.get(name);
          const newType = data.after.get(name);
          const markdown = `### Before\n\n${codeBlock(oldType ?? "Not present")}\n\n### After\n\n${codeBlock(newType ?? "Not present")}`;
          return (
            <List.Item
              key={name}
              title={name}
              subtitle={!oldType ? "Added" : !newType ? "Removed" : "Changed"}
              detail={<List.Item.Detail markdown={markdown} />}
            />
          );
        })}
      </List.Section>
    </List>
  );
}
