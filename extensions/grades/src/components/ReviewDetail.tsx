import { Detail } from "@raycast/api";
import { Business, Review } from "../lib/api";
import {
  authorName,
  businessLabel,
  escapeMarkdown,
  formatDate,
  hasReply,
  ratingLabel,
  replyText,
  siteName,
} from "../lib/format";
import { ReviewActions } from "./ReviewActions";

export function reviewMarkdown(review: Review): string {
  const text = (review.text ?? "").trim();
  const parts = [
    `## ${escapeMarkdown(authorName(review))}`,
    "",
    `${ratingLabel(review)}  ·  ${escapeMarkdown(siteName(review))}`,
  ];
  if (review.title) {
    parts.push("", `**${escapeMarkdown(review.title)}**`);
  }
  parts.push("", text ? escapeMarkdown(text) : `_${escapeMarkdown(review.text_notice || "This review has no text.")}_`);
  const reply = replyText(review);
  if (reply) {
    parts.push("", "---", "", "**Your reply**", "", escapeMarkdown(reply));
  }
  return parts.join("\n");
}

export function ReviewDetail(props: { business: Business; review: Review }) {
  const { business, review } = props;
  const replyStatus = hasReply(review)
    ? review.reply?.status === "saved"
      ? "Saved in Grades.com"
      : "Replied"
    : review.needs_reply
      ? "Needs reply"
      : "No reply";
  return (
    <Detail
      navigationTitle="Review"
      markdown={reviewMarkdown(review)}
      metadata={
        <Detail.Metadata>
          <Detail.Metadata.Label title="Business" text={businessLabel(business)} />
          <Detail.Metadata.Label title="Reviewer" text={authorName(review)} />
          <Detail.Metadata.Label title="Rating" text={ratingLabel(review)} />
          <Detail.Metadata.Label title="Site" text={siteName(review)} />
          <Detail.Metadata.Label title="Published" text={formatDate(review.published_at) || "Unknown"} />
          <Detail.Metadata.Label title="Reply" text={replyStatus} />
        </Detail.Metadata>
      }
      actions={<ReviewActions business={business} review={review} inDetail />}
    />
  );
}
