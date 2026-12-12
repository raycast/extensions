import StoriesWidget from "./stories";
import { Topic } from "../types";
export default function TopStoriesWidget() {
  return <StoriesWidget topic={Topic.FrontPage} />;
}
