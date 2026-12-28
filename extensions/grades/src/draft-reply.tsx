import { ReviewList } from "./components/ReviewList";

/** Pick a review (those needing a reply first); Enter shows an AI-drafted reply to copy or paste. */
export default function Command() {
  return <ReviewList initialFilter="needs-reply" primary="draft" />;
}
