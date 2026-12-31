import { occasions, templatesFor } from "../data/templates.schema";
import { VOICE_RULES } from "../lib/ai";
import { isOccasionId, type OccasionId } from "../types";

type Input = {
  /**
   * Which kind of note: "thanks", "recognition", "encouragement", "welcome", "farewell" or "repair" (an apology).
   * Leave empty to get all of them.
   */
  occasion?: OccasionId;
};

/**
 * Returns Kind Words note templates. Each template is a short frame with {slots} the sender's own facts go into;
 * text in [brackets] is optional and should be dropped when the sender didn't give that detail.
 */
export default async function tool(input: Input = {}) {
  const wanted = isOccasionId(input.occasion) ? occasions.filter((o) => o.id === input.occasion) : occasions;

  return {
    howToUse:
      "Pick one template, fill each {slot} with the user's own words, drop [optional] parts they didn't give, and remove the brackets. If a required detail is missing, ask the user for it instead of inventing one.",
    voiceRules: VOICE_RULES,
    occasions: wanted.map((o) => ({
      id: o.id,
      title: o.title,
      whenToUse: o.hint,
      slots: o.slots.map((s) => ({ key: s.key, meaning: s.label, example: s.placeholder, optional: !!s.optional })),
      templates: templatesFor(o.id).map((t) => t.text),
    })),
  };
}
