import { LocalStorage, type Tool } from "@raycast/api";
import { advised, inList, inRoom, knownZone, loadTold } from "../ai";
import { checkVolume, findZone, volumeLabel, type Zone } from "../view";
import { adjustable, mute, setVolume, stepVolume } from "../volume";

type Input = {
  /** "up" and "down" go a few steps from where it is. "set" goes to an exact level. Call get-zones before "set", so that the user sees the level of now. */
  change: "up" | "down" | "mute" | "unmute" | "set";
  /** Only for "up" and "down": how many steps, from 1 to 5. Left out it is 3, which is "a bit". One step is hard to hear. */
  steps?: number;
  /** Only for "set": the level on the scale that get-zones shows for the zone, such as 40, or -20 for decibels. It is not a percentage. */
  level?: number;
  /** The exact name of a zone from get-zones. If the user named no room, leave it out and do not guess one. Only "set" always needs it: then take the zone with isCurrent, unless a note says to ask. */
  zone?: string;
  /** Only for a zone with several outputs, when the user named one of those rooms: the exact name of that output from get-zones. Left out, all of them change. */
  output?: string;
};

/** Changes the volume of a zone or of one of its outputs, or mutes it. */
export default async function changeVolume(input: Input) {
  const { change, steps = 3, level = NaN, zone: name, output } = input;
  return advised(() =>
    inRoom(async (roon, whole) => {
      const zone = only(whole, output);
      const told = (message: string) => (output ? `${message} for ${zone.display_name} only` : message);
      if (change === "mute" || change === "unmute") return told(await mute(roon, zone, change === "mute"));
      const fixed = zone.outputs?.filter(({ volume }) => !volume).map(({ display_name }) => display_name) ?? [];
      const rest = fixed.length ? ` (fixed volume: ${inList(fixed)})` : "";
      if (change === "set") {
        checkLevel(zone, level);
        if (targetOf(zone) !== (await shownTarget(input, whole))) {
          throw new Error(`${zone.display_name} may have changed since its volume was shown`);
        }
        return told(`${await setVolume(roon, zone, String(level))}${rest}`);
      }
      const count = Math.max(1, Math.min(Math.round(steps), 5));
      let message = "";
      // One by one, because outputs with only plus and minus take no other size.
      for (let step = 0; step < count; step++) message = await stepVolume(roon, zone, change === "up" ? 1 : -1);
      return told(`${message} by ${count === 1 ? "1 step" : `${count} steps`}${rest}`);
    }, name),
  );
}

// An output of a group as if it were a zone, because Roon takes the volume for each output.
function only(zone: Zone, name?: string): Zone {
  if (!name) return zone;
  const rooms = (zone.outputs ?? []).map((output) => ({
    ...zone,
    display_name: output.display_name,
    outputs: [output],
  }));
  const room = findZone(rooms, { name });
  if (room) return room;
  const names = rooms.map(({ display_name }) => display_name).join(", ");
  throw new Error(`${zone.display_name} has no output ${name}. Outputs: ${names}`);
}

// What a level is meant for. By now the name can be that of another output, or the output can have another scale, and 0 is
// silence on one scale and the loudest on the other.
const targetOf = ({ outputs = [] }: Zone) =>
  outputs
    .flatMap(({ output_id: id, volume }) => (volume ? [[id, volume.type, volume.min, volume.max].join()] : []))
    .sort()
    .join("\n");

const cardKey = ({ zone, output, level }: Input) => `card-${JSON.stringify([zone, output, level])}`;

// What the user has approved on the card for this level. Raycast can approve without one, and then it is what the AI has
// seen last.
async function shownTarget(input: Input, { display_name: name }: Zone) {
  const key = cardKey(input);
  const approved = await LocalStorage.getItem<string>(key);
  // Once only, because the next time there may be no card.
  if (approved) await LocalStorage.removeItem(key);
  const seen = approved ? undefined : findZone(await loadTold(), { name });
  return approved ?? (seen && targetOf(only(seen, input.output)));
}

// Returns the outputs that take this level.
function checkLevel(zone: Zone, level: number) {
  const outputs = adjustable(zone);
  for (const output of outputs) checkVolume(output, String(level));
  // 0 is silence on one scale and the loudest in decibels.
  if (new Set(outputs.map(({ volume }) => volume?.type)).size > 1) {
    throw new Error(`The outputs of ${zone.display_name} have different scales`);
  }
  return outputs;
}

// A wrong level can be far too loud. The rest is small, or undone in a moment.
export const confirmation: Tool.Confirmation<Input> = async (input) => {
  const { change, level = NaN, zone: name, output } = input;
  return change === "set"
    ? advised(async () => {
        const known = await knownZone(name);
        const zone = only(known.zone, output);
        // Here too, because a card for a level that Roon refuses would be of no use.
        const outputs = checkLevel(zone, level);
        await LocalStorage.setItem(cardKey(input), targetOf(zone));
        const wanted = outputs[0].volume?.type === "db" ? `${level} dB` : String(level);
        const levels = outputs.map((output) => `${output.display_name} ${volumeLabel(output)}`);
        const current = levels.length > 1 ? inList(levels) : volumeLabel(outputs[0]);
        return {
          message: `Set **${zone.display_name}** volume to **${wanted}**?`,
          info: [
            { name: "Zone", value: zone.display_name },
            { name: "Current", value: known.isRecent ? current : undefined },
            { name: "New", value: wanted },
          ],
        };
      })
    : undefined;
};
