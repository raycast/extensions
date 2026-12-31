import { Action, ActionPanel, Color, Icon, List } from "@raycast/api";
import { useCachedPromise } from "@raycast/utils";
import { BrelloActions } from "./components/BrelloActions";
import { ProblemView } from "./components/ProblemView";
import { helper } from "./lib/brello";
import { Checkup, problemOf, readers } from "./lib/helper";

function tint(status: string): Color {
  switch (status) {
    case "Good":
      return Color.Green;
    case "Worth a look":
      return Color.Yellow;
    case "Needs attention":
      return Color.Red;
    default:
      return Color.SecondaryText;
  }
}

function scoreTint(score: number): Color {
  if (score >= 80) return Color.Green;
  if (score >= 60) return Color.Yellow;
  return Color.Red;
}

/** The whole checkup as text, for pasting into a message. */
function report(checkup: Checkup): string {
  const lines = [`Mac health score: ${checkup.score} of 100 (${checkup.grade}). ${checkup.verdict}`];
  if (checkup.attention.length > 0) {
    lines.push("", "Needs attention:", ...checkup.attention.map((item) => `- ${item.title}: ${item.detail}`));
  }
  lines.push("", "Areas:", ...checkup.areas.map((area) => `- ${area.area}: ${area.verdict}`));
  return lines.join("\n");
}

export default function MacHealth() {
  const { data, error, isLoading, revalidate } = useCachedPromise(() => readers.checkup(helper()), [], {
    keepPreviousData: true,
  });

  if (error && !data) return <ProblemView problem={problemOf(error)} onRetry={revalidate} />;

  const actions = (openTitle: string) => (
    <ActionPanel>
      <BrelloActions openTitle={openTitle} onReload={revalidate} />
      {data && (
        <ActionPanel.Section>
          <Action.CopyToClipboard title="Copy Report" content={report(data)} />
        </ActionPanel.Section>
      )}
    </ActionPanel>
  );

  return (
    <List isLoading={isLoading} isShowingDetail={Boolean(data)} searchBarPlaceholder="Filter the checkup">
      {data && (
        <>
          <List.Section title="Health Score">
            <List.Item
              title={`${data.score} of 100`}
              subtitle={data.grade}
              icon={{ source: Icon.Heartbeat, tintColor: scoreTint(data.score) }}
              detail={
                <List.Item.Detail
                  markdown={`# ${data.score} of 100\n\n**${data.grade}.** ${data.verdict}\n\nEverything here is read only. To fix anything, open Brello's Health: every fix is asked there first.`}
                  metadata={
                    <List.Item.Detail.Metadata>
                      <List.Item.Detail.Metadata.TagList title="Grade">
                        <List.Item.Detail.Metadata.TagList.Item text={data.grade} color={scoreTint(data.score)} />
                      </List.Item.Detail.Metadata.TagList>
                      <List.Item.Detail.Metadata.Label
                        title="Worth a Look"
                        text={data.attention.length === 0 ? "Nothing" : String(data.attention.length)}
                      />
                      {data.read && (
                        <List.Item.Detail.Metadata.Label
                          title="Checked"
                          text={new Date(data.read).toLocaleString(undefined, {
                            dateStyle: "medium",
                            timeStyle: "short",
                          })}
                        />
                      )}
                    </List.Item.Detail.Metadata>
                  }
                />
              }
              actions={actions("Open Brello's Health")}
            />
          </List.Section>
          <List.Section
            title="Needs Attention"
            subtitle={data.attention.length === 0 ? "Nothing" : String(data.attention.length)}
          >
            {data.attention.map((item) => (
              <List.Item
                key={`${item.area}-${item.title}`}
                title={item.title}
                keywords={[item.area]}
                icon={{ source: Icon.ExclamationMark, tintColor: tint(item.status) }}
                detail={
                  <List.Item.Detail
                    markdown={`## ${item.title}\n\n${item.detail}\n\nFix it in Brello's Health: every fix is asked there first.`}
                    metadata={
                      <List.Item.Detail.Metadata>
                        <List.Item.Detail.Metadata.Label title="Area" text={item.area} />
                        <List.Item.Detail.Metadata.TagList title="Status">
                          <List.Item.Detail.Metadata.TagList.Item text={item.status} color={tint(item.status)} />
                        </List.Item.Detail.Metadata.TagList>
                      </List.Item.Detail.Metadata>
                    }
                  />
                }
                actions={actions("Fix in Brello")}
              />
            ))}
          </List.Section>
          <List.Section title="Areas">
            {data.areas.map((area) => (
              <List.Item
                key={area.area}
                title={area.area}
                icon={{ source: Icon.CircleFilled, tintColor: tint(area.status) }}
                detail={
                  <List.Item.Detail
                    markdown={`## ${area.area}\n\n${area.verdict}`}
                    metadata={
                      <List.Item.Detail.Metadata>
                        <List.Item.Detail.Metadata.TagList title="Status">
                          <List.Item.Detail.Metadata.TagList.Item text={area.status} color={tint(area.status)} />
                        </List.Item.Detail.Metadata.TagList>
                      </List.Item.Detail.Metadata>
                    }
                  />
                }
                actions={actions("Open Brello's Health")}
              />
            ))}
          </List.Section>
        </>
      )}
    </List>
  );
}
