import { Action, ActionPanel, Form, Icon, Keyboard, List, useNavigation } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { useRef, useState } from "react";
import { compare } from "./api";
import {
  endings,
  outcome,
  parseNames,
  priceLink,
  report,
  sections,
  type Candidate,
  type Query,
  type Registry,
} from "./names";

export default function CheckProjectNames() {
  const { push } = useNavigation();
  const [problem, setProblem] = useState<string>();
  function submit(values: { names: string; registry: string; preferred: string }) {
    const labels = parseNames(values.names);
    if (typeof labels === "string") {
      setProblem(labels);
      return;
    }
    const registries: Registry[] =
      values.registry === "both" ? ["npm", "PyPI"] : [values.registry === "npm" ? "npm" : "PyPI"];
    const preferred = endings.find((item) => item === values.preferred) ?? endings[0];
    push(<Results query={{ labels, registries, preferred }} />);
  }
  return (
    <Form
      actions={
        <ActionPanel>
          <Action.SubmitForm title="Check Project Names" icon={Icon.MagnifyingGlass} onSubmit={submit} />
        </ActionPanel>
      }
    >
      <Form.TextArea
        id="names"
        title="Project Names"
        placeholder={"tasklyn\nworkzen"}
        error={problem}
        onChange={() => setProblem(undefined)}
      />
      <Form.Description text="Enter up to four names, one per line or separated by commas. Use bare names without a scope or domain ending." />
      <Form.Dropdown id="registry" title="Packages" defaultValue="both">
        <Form.Dropdown.Item value="both" title="npm and PyPI" />
        <Form.Dropdown.Item value="npm" title="npm only" />
        <Form.Dropdown.Item value="PyPI" title="PyPI only" />
      </Form.Dropdown>
      <Form.Dropdown id="preferred" title="Preferred Domain" defaultValue={endings[0]}>
        {endings.map((tld) => (
          <Form.Dropdown.Item key={tld} title={`.${tld}`} value={tld} />
        ))}
      </Form.Dropdown>
      <Form.Description text="When you submit, the selected registries receive the names and Findadomain.name checks all six domain endings. Unlisted packages can still be reserved." />
    </Form>
  );
}

function ProjectDetail({ row }: { row: Candidate }) {
  const Metadata = List.Item.Detail.Metadata;
  return (
    <List.Item.Detail
      metadata={
        <Metadata>
          {row.packages.map((pkg) => (
            <Metadata.Label
              key={pkg.registry}
              title={`${pkg.registry} · ${pkg.name}`}
              text={pkg.state}
              icon={pkg.state === "Unknown" ? Icon.QuestionMarkCircle : Icon.Box}
            />
          ))}
          <Metadata.Separator />
          {row.domains.map((domain) => (
            <Metadata.Label
              key={domain.name}
              title={domain.name}
              text={domain.state}
              icon={
                domain.state === "Available"
                  ? Icon.CheckCircle
                  : domain.state === "Unknown"
                    ? Icon.QuestionMarkCircle
                    : Icon.Globe
              }
            />
          ))}
          <Metadata.Separator />
          <Metadata.Label title="Unlisted" text="No public record. May be reserved." />
        </Metadata>
      }
    />
  );
}

function Results({ query }: { query: Query }) {
  const abortable = useRef<AbortController>(null);
  const { pop } = useNavigation();
  const { data, isLoading, error, revalidate } = usePromise(
    (input: Query) => compare(input, abortable.current?.signal),
    [query],
    { abortable, failureToastOptions: { title: "Could not check these names" } },
  );
  const failed =
    error ||
    !data ||
    data.rows.every((row) => [...row.packages, ...row.domains].every((item) => item.state === "Unknown"));
  if (isLoading || failed) {
    return (
      <List
        isLoading={isLoading}
        navigationTitle="Project Names"
        searchBarPlaceholder={isLoading ? "Checking project names" : "Try again to load project names"}
      >
        <List.EmptyView
          icon={isLoading ? Icon.MagnifyingGlass : Icon.ExclamationMark}
          title={isLoading ? "Checking Project Names" : "No Checks Returned a Result"}
          description={
            isLoading
              ? `Looking up ${query.registries.join(" and ")} and matching domains.`
              : "Check your connection or try again in a moment."
          }
          actions={
            !isLoading ? (
              <ActionPanel>
                <Action title="Try Again" icon={Icon.ArrowClockwise} onAction={revalidate} />
              </ActionPanel>
            ) : undefined
          }
        />
      </List>
    );
  }
  const { rows, checked } = data;
  return (
    <List
      isShowingDetail
      navigationTitle={`${query.registries.join(" + ")} · .${query.preferred} preferred`}
      searchBarPlaceholder="Filter project names"
    >
      {sections.map((section) => {
        const group = rows.filter((row) => outcome(row) === section);
        if (!group.length) return null;
        return (
          <List.Section key={section} title={section}>
            {group.map((row) => {
              const matches = row.domains.filter((domain) => domain.state === "Available");
              const conflicts = row.packages.filter((pkg) => pkg.state === "Listed").map((pkg) => pkg.registry);
              const incomplete = [...row.packages, ...row.domains].some((item) => item.state === "Unknown");
              const summary = conflicts.length
                ? conflicts.join(" + ")
                : matches.map((d) => d.name.slice(row.label.length)).join(" ");
              return (
                <List.Item
                  key={row.label}
                  id={row.label}
                  title={row.label}
                  icon={
                    conflicts.length
                      ? Icon.Box
                      : incomplete
                        ? Icon.QuestionMarkCircle
                        : matches.length
                          ? Icon.CheckCircle
                          : Icon.Globe
                  }
                  accessories={summary ? [{ text: summary }] : []}
                  detail={<ProjectDetail row={row} />}
                  actions={
                    <ActionPanel>
                      <Action.CopyToClipboard title="Copy Project Name" icon={Icon.Clipboard} content={row.label} />
                      {matches.length > 0 && (
                        <ActionPanel.Section title="Findadomain.name">
                          {matches.map(({ name }, index) => (
                            <Action.OpenInBrowser
                              key={name}
                              title={`Compare Prices for ${name}`}
                              icon={Icon.Globe}
                              url={priceLink(name)}
                              shortcut={index === 0 ? Keyboard.Shortcut.Common.Open : undefined}
                            />
                          ))}
                        </ActionPanel.Section>
                      )}
                      <ActionPanel.Section>
                        <Action.CopyToClipboard
                          title="Copy Comparison"
                          icon={Icon.Clipboard}
                          content={report(rows, checked)}
                          shortcut={Keyboard.Shortcut.Common.Copy}
                        />
                        <Action
                          title="Check Again"
                          icon={Icon.ArrowClockwise}
                          onAction={revalidate}
                          shortcut={Keyboard.Shortcut.Common.Refresh}
                        />
                        <Action title="Edit Shortlist" icon={Icon.Pencil} onAction={pop} />
                      </ActionPanel.Section>
                    </ActionPanel>
                  }
                />
              );
            })}
          </List.Section>
        );
      })}
    </List>
  );
}
