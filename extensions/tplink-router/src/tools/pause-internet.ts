import { Tool } from "@raycast/api";
import { readTable, tableUpdate } from "../lib/api";
import { withRouter } from "../lib/session";

const FORM = "admin/smart_network?form=patrol_owner_list";

type Input = {
  /** The Parental Controls profile's name, e.g. "Kids". */
  profile: string;
  /** true pauses the internet for every device of the profile, false resumes it. */
  paused: boolean;
};

export const confirmation: Tool.Confirmation<Input> = async (input) => ({
  message: `${input.paused ? "Pause" : "Resume"} the internet for the “${input.profile}” profile?`,
});

/** Pauses or resumes the internet for a Parental Controls profile. Lists the profile names when there's no match. */
export default async function tool(input: Input) {
  return withRouter(async (client) => {
    const rows = (await readTable(client, FORM, "load")) ?? [];
    const index = rows.findIndex((r) => String(r.name).toLowerCase() === input.profile.trim().toLowerCase());
    if (index < 0)
      return `No profile named “${input.profile}”. Profiles: ${rows.map((r) => r.name).join(", ") || "none"}`;
    await tableUpdate(client, FORM, "load", rows[index], "owner_id", { internet_blocked: input.paused });
    return `Internet ${input.paused ? "paused" : "resumed"} for ${rows[index].name}`;
  });
}
