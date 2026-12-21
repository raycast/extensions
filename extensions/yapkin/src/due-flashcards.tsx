import { open, showHUD, showToast, Toast } from "@raycast/api";
import { yapkin } from "./api";

export default async function Command() {
  try {
    const { dueCount, more } = await yapkin<{ dueCount: number; more: boolean }>("/flashcards/due");
    if (dueCount === 0) {
      await showHUD("Nothing due. You're all caught up");
      return;
    }
    const count = more ? "99+" : String(dueCount);
    await showHUD(`${count} flashcard${dueCount === 1 ? "" : "s"} due. Opening Yapkin`);
    await open("https://learn.yapkin.app/practice");
  } catch (error) {
    await showToast({
      style: Toast.Style.Failure,
      title: "Couldn't check your flashcards",
      message: error instanceof Error ? error.message : String(error),
    });
  }
}
