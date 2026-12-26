import { tily } from "./tily";

export default async function Command() {
  await tily("keep-awake/toggle", "Keep Awake toggled");
}
