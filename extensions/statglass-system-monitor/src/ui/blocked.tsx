// A whole screen that has nothing to show yet: what is in the way, and the steps that help.
import { Action, ActionPanel, Icon, type Keyboard, List, environment, open } from "@raycast/api";
import type { ReactElement } from "react";
import { type ArtKind, blockedCard, emptyIcon } from "../charts/notice";
import { chartTheme } from "../charts/theme";
import { IS_TINYCAST } from "./launcher";

export type Step = { title: string; icon: Icon; run: () => unknown; shortcut?: Keyboard.Shortcut };
export const APPROVAL_ADVICE = "Tailscale asks you to confirm this connection in your browser.";
export const approveStep = (url: string): Step => ({
  title: "Approve in Tailscale",
  icon: Icon.Globe,
  run: () => open(url),
});

type Props = {
  kind: ArtKind;
  title: string;
  advice?: string;
  /** The most helpful first. Return runs it. */
  steps: Step[];
  isLoading?: boolean;
  dropdown?: ReactElement<List.Dropdown.Props>;
};

const StepAction = ({ title, icon, shortcut, run }: Step) => (
  <Action title={title} icon={icon} shortcut={shortcut} onAction={() => void run()} />
);

export function BlockedScreen({ kind, title, advice, steps, isLoading, dropdown }: Props) {
  // Tinycast leaves out the actions of an empty screen, so there each step is a row, with the picture beside it.
  if (IS_TINYCAST && !isLoading) {
    const card = blockedCard(chartTheme(environment.appearance === "light" ? "light" : "dark"), {
      kind,
      title,
      advice,
    });
    return (
      <List isShowingDetail searchBarAccessory={dropdown} searchBarPlaceholder="Filter actions">
        <List.Section title="What You Can Do">
          {steps.map((s, i) => (
            <List.Item
              key={s.title}
              title={s.title}
              icon={s.icon}
              detail={<List.Item.Detail markdown={card.image(0)} />}
              actions={
                <ActionPanel>
                  {[s, ...steps.filter((_, k) => k !== i)].map((x) => (
                    <StepAction key={x.title} {...x} />
                  ))}
                </ActionPanel>
              }
            />
          ))}
        </List.Section>
      </List>
    );
  }
  return (
    <List isLoading={isLoading} searchBarAccessory={dropdown}>
      <List.EmptyView
        icon={emptyIcon(kind)}
        title={title}
        description={advice}
        actions={
          <ActionPanel>
            {steps.map((s) => (
              <StepAction key={s.title} {...s} />
            ))}
          </ActionPanel>
        }
      />
    </List>
  );
}
