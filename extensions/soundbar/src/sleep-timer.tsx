import { LaunchProps } from "@raycast/api";
import { wrong } from "./lib/quick";
import { change, rememberSleep, sleepWords, wholeNumber } from "./lib/soundbar";

/** SoundBar takes up to 240 minutes. Empty starts 30; "off" cancels a timer. */
export default async function SleepTimer(props: LaunchProps<{ arguments: Arguments.SleepTimer }>) {
  const typed = (props.arguments.minutes ?? "").trim().toLowerCase();
  if (["off", "cancel", "stop", "0"].includes(typed)) {
    if (await change(sleepWords("off"), "Couldn't cancel the timer")) rememberSleep("off");
    return;
  }
  const minutes = typed ? wholeNumber(typed, 1, 240) : 30;
  if (minutes === undefined) return wrong("Give minutes from 1 to 240, or off");
  if (await change(sleepWords(minutes), "Couldn't start the timer")) rememberSleep(minutes);
}
