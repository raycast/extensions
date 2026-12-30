import { open, showHUD } from "@raycast/api";
import { showFailureToast } from "@raycast/utils";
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
    await showFailureToast(error, { title: "Couldn't check your flashcards" });
  }
}
