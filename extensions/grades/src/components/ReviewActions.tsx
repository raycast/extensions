import { Action, ActionPanel, Icon, Keyboard } from "@raycast/api";
import { ReactNode } from "react";
import { Business, Review } from "../lib/api";
import { dashboardUrl, safeUrl, siteName } from "../lib/format";
import { SHORTCUTS } from "../lib/shortcuts";
import { DraftInstructionsForm, DraftReplyView } from "./DraftReplyView";
import { ReviewDetail } from "./ReviewDetail";

export function ReviewActions(props: {
  business: Business;
  review: Review;
  /** "draft" puts Draft Reply first (the Draft Reply command). */
  primary?: "detail" | "draft";
  inDetail?: boolean;
  extra?: ReactNode;
}) {
  const { business, review } = props;
  const text = (review.text ?? "").trim();
  const dashboard = dashboardUrl(review);
  const external = safeUrl(review.external_url);

  const detail = props.inDetail ? null : (
    <Action.Push
      key="detail"
      title="Show Review"
      icon={Icon.Eye}
      target={<ReviewDetail business={business} review={review} />}
    />
  );
  const draft = (
    <Action.Push
      key="draft"
      title="Draft Reply"
      icon={Icon.Wand}
      shortcut={SHORTCUTS.draftReply}
      target={<DraftReplyView business={business} review={review} />}
    />
  );

  return (
    <ActionPanel>
      <ActionPanel.Section>{props.primary === "draft" ? [draft, detail] : [detail, draft]}</ActionPanel.Section>
      <ActionPanel.Section>
        <Action.Push
          title="Draft Reply with Instructions"
          icon={Icon.Pencil}
          shortcut={SHORTCUTS.draftWithInstructions}
          target={<DraftInstructionsForm business={business} review={review} />}
        />
        {text ? (
          <Action.CopyToClipboard title="Copy Review Text" content={text} shortcut={Keyboard.Shortcut.Common.Copy} />
        ) : null}
        {dashboard ? (
          <Action.OpenInBrowser title="Open in Grades.com" url={dashboard} shortcut={Keyboard.Shortcut.Common.Open} />
        ) : null}
        {external ? (
          <Action.OpenInBrowser
            title={`Open on ${siteName(review)}`}
            url={external}
            shortcut={Keyboard.Shortcut.Common.OpenWith}
          />
        ) : null}
      </ActionPanel.Section>
      {props.extra}
    </ActionPanel>
  );
}
