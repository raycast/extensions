import StoriesWidget from "./stories";
import { Topic } from "../types";
export default function LatestStoriesWidget() {
  return <StoriesWidget topic={Topic.Newest} />;
}
