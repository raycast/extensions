import { useCallback, useRef, useState } from "react";
import { KnowledgeCard, Persona } from "../types";
import { loadPersonaKnowledgeCards } from "./data-loader";

interface Selection {
  personaId: string;
  cards: KnowledgeCard[];
  ids: string[];
  loading: boolean;
  failed?: boolean;
}

// Keep the options and selected IDs in the same snapshot as their owner.
// A new snapshot also invalidates callbacks retained by a previous form render.
export function usePersonaCards(personas: Persona[], initial?: Omit<Selection, "loading">) {
  const [selection, setSelection] = useState<Selection>({
    personaId: "",
    cards: [],
    ids: [],
    ...initial,
    loading: false,
  });
  const current = useRef(selection);
  const replace = useCallback((next: Selection) => {
    current.current = next;
    setSelection(next);
  }, []);
  const initialize = useCallback(
    (personaId: string, cards: KnowledgeCard[], ids: string[], failed = false) => {
      replace({ personaId, cards, ids, loading: false, failed });
    },
    [replace],
  );
  const change = useCallback(
    async (personaId: string) => {
      if (current.current.personaId === personaId && !current.current.failed) return;
      const pending = { personaId, cards: [], ids: [], loading: true };
      replace(pending);
      const { knowledgeCards, defaultKnowledgeCards, cardsFailed } = await loadPersonaKnowledgeCards(
        personaId,
        personas,
      );
      if (current.current === pending) initialize(personaId, knowledgeCards, defaultKnowledgeCards, cardsFailed);
    },
    [initialize, personas, replace],
  );
  function select(ids: string[]) {
    if (current.current.cards !== selection.cards || current.current.loading || current.current.failed) return;
    const allowed = new Set(selection.cards.map((card) => card.knowledgeCardId));
    replace({ ...selection, ids: ids.filter((id) => allowed.has(id)) });
  }
  function snapshot(personaId: string) {
    return current.current.cards === selection.cards &&
      current.current.personaId === personaId &&
      !selection.loading &&
      !selection.failed &&
      selection.personaId === personaId &&
      personas.some((p) => p.personaId === personaId)
      ? current.current
      : undefined;
  }
  return { ...selection, initialize, change, select, snapshot };
}
