import { TrainingType } from "../types";

const SKILL_TYPES: Record<string, TrainingType[]> = {
  writing: [TrainingType.WRITING, TrainingType.WRITING_SELECTION],
  listening: [TrainingType.LISTENING, TrainingType.MATCHING_LEARNING_ITEM_LISTENING],
  speaking: [TrainingType.SPEAKING],
};

/** Leaves out skills turned off in Polidict's settings, unless the mode is only that skill. */
export function withoutSkillsOff(types: TrainingType[], skillsOff: readonly string[] = []): TrainingType[] {
  const off = skillsOff.flatMap((skill) => SKILL_TYPES[skill] ?? []);
  const on = types.filter((type) => !off.includes(type));
  return on.length ? on : types;
}
