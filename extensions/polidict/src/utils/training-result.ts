import type {
  GenericTrainingResultItem,
  LearningItemDefinitionIdentifier,
  MatchingDefinitionItem,
  QuizTrainingItem,
  TrainingType,
} from "../types";

/** The backend counts an answer as correct only when it names the same word and meaning as the question. */
export function trainingResultItem(
  question: LearningItemDefinitionIdentifier,
  correct: boolean,
  trainingType: TrainingType,
): GenericTrainingResultItem {
  return { question, answers: correct ? [question] : [], trainingType };
}

export function markCorrect(result: GenericTrainingResultItem): GenericTrainingResultItem {
  return { ...result, answers: [result.question] };
}

/** Without the meaning, a quiz answer would grade every meaning of the word. */
export function quizQuestion(payload: QuizTrainingItem): LearningItemDefinitionIdentifier {
  return {
    learningItemId: payload.learningItemId,
    definitionId: payload.options.find((option) => option.answer)?.definition.id,
  };
}

/** A wrong pair is a miss for the word's own meaning, not for the one it was paired with. */
export function matchingQuestion(
  learningItemId: string,
  definitions: MatchingDefinitionItem[],
): LearningItemDefinitionIdentifier {
  return {
    learningItemId,
    definitionId: definitions.find((definition) => definition.learningItemId === learningItemId)?.definitionId,
  };
}

/** A missed word comes back until it is answered right; those retries must not count as recall. */
export function withoutPassedRetries(items: GenericTrainingResultItem[]): GenericTrainingResultItem[] {
  const missed = new Set<string>();
  return items.filter(({ question, answers, trainingType }) => {
    const key = JSON.stringify([trainingType, question.learningItemId, question.definitionId]);
    if (answers.length === 0) missed.add(key);
    return answers.length === 0 || !missed.has(key);
  });
}
