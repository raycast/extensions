import { request } from "../nori";
type Input = { view: "now" | "queue" | "devices" | "playlists" | "week" };
export default async function player({ view }: Input) {
  switch (view) {
    case "now": {
      const { song, playing, position, device } = await request("now");
      return { song, playing, positionMs: position, device };
    }
    case "queue": {
      const { rows, total } = await request("queue", {});
      return {
        rows: rows.slice(0, 20),
        total,
      };
    }
    case "week":
      return request("week");
    case "devices":
      return request("devices");
    case "playlists":
      return request("playlists");
  }
}
