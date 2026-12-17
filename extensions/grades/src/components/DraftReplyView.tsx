import { Action, ActionPanel, Detail, Form, Icon, Keyboard, useNavigation } from "@raycast/api";
import { showFailureToast, usePromise } from "@raycast/utils";
import { Business, Review, Tone } from "../lib/api";
import { client } from "../lib/business";
import { authorName, businessLabel, escapeMarkdown, ratingLabel, siteName } from "../lib/format";
import { SHORTCUTS } from "../lib/shortcuts";
import { PreferencesAction } from "./BusinessActions";

const NOTE =
  "This is a draft to copy. Grades.com does not save or post it: read it, change it if needed, and post it yourself where you reply to this review.";

/** Asks Grades.com for one AI reply draft. Every draft counts toward the business's monthly AI drafts. */
export function DraftReplyView(props: { business: Business; review: Review; instructions?: string; tone?: Tone }) {
  const { business, review, instructions, tone } = props;
  const { data, isLoading, error, revalidate } = usePromise(
    (company: string, reviewId: string, wish?: string, voice?: Tone) =>
      client().draftReply(company, reviewId, { instructions: wish, tone: voice }),
    [business.uuid, review.uuid, instructions, tone],
    {
      onError: async (err) => {
        await showFailureToast(err, { title: "Could not draft a reply" });
      },
    },
  );

  const reviewText = (review.text ?? "").trim();
  const parts = [`> ${escapeMarkdown(NOTE)}`, ""];
  if (isLoading) {
    parts.push("Writing a draft…");
  } else if (error) {
    parts.push(`**No draft.** ${escapeMarkdown(error.message)}`);
  } else if (data) {
    parts.push("## Draft Reply", "", escapeMarkdown(data.draft));
    if (data.draft_en && data.draft_en !== data.draft) {
      parts.push("", "**English translation (for you, do not post):**", "", escapeMarkdown(data.draft_en));
    }
  }
  parts.push(
    "",
    "---",
    "",
    `**Review by ${escapeMarkdown(authorName(review))}** · ${ratingLabel(review)} · ${escapeMarkdown(siteName(review))}`,
    "",
    reviewText ? escapeMarkdown(reviewText) : `_${escapeMarkdown(review.text_notice || "No review text.")}_`,
  );

  return (
    <Detail
      navigationTitle="Draft Reply"
      isLoading={isLoading}
      markdown={parts.join("\n")}
      metadata={
        data ? (
          <Detail.Metadata>
            <Detail.Metadata.Label title="Business" text={businessLabel(business)} />
            <Detail.Metadata.Label title="Saved or Posted" text="No, copy it to use it" />
            {data.needs_review ? (
              <Detail.Metadata.Label title="Check" text="Read this draft carefully before you use it" icon={Icon.Eye} />
            ) : null}
            {data.remaining_this_month !== null ? (
              <Detail.Metadata.Label title="AI Drafts Left This Month" text={String(data.remaining_this_month)} />
            ) : null}
          </Detail.Metadata>
        ) : undefined
      }
      actions={
        <ActionPanel>
          {data ? (
            <>
              <Action.CopyToClipboard title="Copy Draft" content={data.draft} />
              <Action.Paste title="Paste Draft" content={data.draft} />
            </>
          ) : null}
          <Action.Push
            title="Draft with Instructions"
            icon={Icon.Pencil}
            shortcut={SHORTCUTS.draftWithInstructions}
            target={<DraftInstructionsForm business={business} review={review} />}
          />
          <Action
            title="Write Another Draft"
            icon={Icon.ArrowClockwise}
            shortcut={Keyboard.Shortcut.Common.Refresh}
            onAction={revalidate}
          />
          {reviewText ? (
            <Action.CopyToClipboard
              title="Copy Review Text"
              content={reviewText}
              shortcut={Keyboard.Shortcut.Common.Copy}
            />
          ) : null}
          <PreferencesAction />
        </ActionPanel>
      }
    />
  );
}

/** Optional wishes and tone for the next draft. */
export function DraftInstructionsForm(props: { business: Business; review: Review }) {
  const { push } = useNavigation();
  return (
    <Form
      navigationTitle="Draft with Instructions"
      actions={
        <ActionPanel>
          <Action.SubmitForm
            title="Draft Reply"
            icon={Icon.Wand}
            onSubmit={(values: { instructions: string; tone: string }) =>
              push(
                <DraftReplyView
                  business={props.business}
                  review={props.review}
                  instructions={values.instructions}
                  tone={values.tone === "" ? undefined : (values.tone as Tone)}
                />,
              )
            }
          />
        </ActionPanel>
      }
    >
      <Form.Description text="Grades.com writes a draft in the voice set for this business. Nothing is saved or posted." />
      <Form.TextArea
        id="instructions"
        title="Instructions"
        placeholder="What the reply should mention or avoid"
        info="Up to 1,000 characters."
      />
      <Form.Dropdown id="tone" title="Tone" defaultValue="">
        <Form.Dropdown.Item value="" title="Business Default" />
        <Form.Dropdown.Item value="professional" title="Professional" />
        <Form.Dropdown.Item value="friendly" title="Friendly" />
        <Form.Dropdown.Item value="apologetic" title="Apologetic" />
      </Form.Dropdown>
    </Form>
  );
}
