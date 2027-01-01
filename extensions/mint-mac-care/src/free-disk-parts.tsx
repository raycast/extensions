import { Action, ActionPanel, Color, Icon, List, useNavigation } from "@raycast/api";
import { useSyncExternalStore } from "react";
import { appearanceNow } from "./appearance";
import { chooseLine, picturesMarkdown } from "./free-disk-panes";
import { figurePicture, figureRows, nowBytes, partsRunTitle } from "./free-disk-figures";
import { SECTION_NOTES, partsOfSource, sameOwner } from "./free-disk-sources";
import type { SourcePart } from "./free-disk-sources";
import { chooseSection, cleanPlan, tickAll } from "./free-disk-list";
import type { Feed, Section, Ticks } from "./free-disk-list";
import { formatCompact } from "./mint-cli";
import { emptyBucket } from "./mint-panes";

/**
 * Choose Parts… (⌘↵ on a source): what one tool or place is made of, each part ticked or left out whole, and the
 * figure beside it moving with the ticks. ↵ gives back what is ticked in the part's section and nothing else; for an AI
 * tool its caches and what is yours of it are sections of their own. It lists what Free Disk lists now (`feed`) and
 * its ticks are Free Disk's (`onChange`), as Choose Items…; `onRun` goes back to Free Disk, where the run is shown.
 */
export function ChooseParts({
  section: pushed,
  feed,
  sizes,
  conversations,
  onChange,
  onRun,
}: {
  section: Section;
  feed: Feed<Section[]>;
  sizes?: ReadonlyMap<string, number>;
  conversations?: number;
  onChange: (update: (current: Ticks) => Ticks) => void;
  onRun: (section: Section) => void;
}) {
  const { pop } = useNavigation();
  const buckets = useSyncExternalStore(feed.subscribe, feed.get);
  const own = chooseSection(buckets, pushed);
  const title = pushed.source?.title ?? pushed.title;
  const shown = [own, ...sameOwner(buckets, own)].filter((section) => section.rows.length);
  const appearance = appearanceNow();
  return (
    <List isShowingDetail navigationTitle={`Free Disk › ${title}`} searchBarPlaceholder={`Search ${title}…`}>
      {shown.length ? (
        shown.map((section) => {
          const bucket = buckets.find((candidate) => candidate.key === section.key) ?? section;
          const plan = cleanPlan([section])[0];
          const markdown = picturesMarkdown(
            [
              figurePicture({
                section,
                bucket,
                appearance,
                now: section.key === "optimizable" ? nowBytes(figureRows(section), sizes) : undefined,
                conversations: section.key === "optimizable" ? conversations : undefined,
              }),
            ],
            title,
          );
          const name = emptyBucket(section.key).title;
          return (
            <List.Section
              key={section.key}
              title={name}
              subtitle={plan ? chooseLine(section) : (SECTION_NOTES[section.key] ?? "You decide")}
            >
              {partsOfSource(section).map((part) => (
                <List.Item
                  key={part.title}
                  icon={tickIcon(part, section.color)}
                  title={part.title}
                  accessories={[{ text: formatCompact(part.bytes) }]}
                  detail={<List.Item.Detail markdown={markdown} />}
                  actions={
                    <ActionPanel>
                      {plan ? (
                        <Action
                          title={partsRunTitle(plan, section.source)}
                          icon={plan.how === "optimize" ? Icon.Stars : Icon.Trash}
                          style={plan.how === "optimize" ? Action.Style.Regular : Action.Style.Destructive}
                          onAction={() => {
                            pop();
                            onRun(section);
                          }}
                        />
                      ) : null}
                      <Action
                        title={part.ticked ? `Leave out ${part.title}` : `Choose ${part.title}`}
                        icon={part.ticked ? Icon.Circle : Icon.CheckCircle}
                        onAction={() =>
                          onChange((current) =>
                            tickAll(
                              section.key,
                              part.rows.map((row) => row.entry),
                              !part.ticked,
                              current,
                            ),
                          )
                        }
                      />
                      <Action title="Back to Free Disk" icon={Icon.ArrowLeft} onAction={pop} />
                    </ActionPanel>
                  }
                />
              ))}
            </List.Section>
          );
        })
      ) : (
        <List.EmptyView icon={Icon.CheckCircle} title={`Nothing left in ${title}`} />
      )}
    </List>
  );
}

function tickIcon(part: SourcePart, color: string) {
  if (!part.ticked) return { source: Icon.Circle, tintColor: Color.SecondaryText };
  return { source: part.ticked === part.rows.length ? Icon.CheckCircle : Icon.CircleProgress50, tintColor: color };
}
