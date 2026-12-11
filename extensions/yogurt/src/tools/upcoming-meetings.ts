import { api } from "../lib/meetings";
export default async function upcomingMeetings() {
  return api.upcoming();
}
