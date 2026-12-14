import { talks } from "../api";
export default async function tool() {
  return (await talks(false)).map(({ id, title, event_name, scheduled_at, state }) => ({
    id,
    title,
    event_name,
    scheduled_at,
    state,
  }));
}
