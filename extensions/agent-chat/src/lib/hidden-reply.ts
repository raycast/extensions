import type { ChatSession } from "./chat-session.ts";

type Result = "complete" | "error";

/** Arm only on an explicit hide. Completion may race the native hide promise. */
export function createHiddenReplyReminder(
  session: Pick<ChatSession, "getSnapshot" | "subscribe">,
  hide: () => Promise<void>,
  notify: (result: Result) => Promise<void>,
) {
  let pending: { id: string; unsubscribe: () => void } | undefined;
  function cancel() {
    pending?.unsubscribe();
    pending = undefined;
  }
  return {
    cancel,
    async hide() {
      const snapshot = session.getSnapshot();
      const id = snapshot.turns.at(-1)?.id;
      if (!snapshot.running || !id) return;
      if (pending?.id === id) {
        await hide();
        return;
      }
      cancel();
      let hidden = false;
      let result: Result | undefined;
      const ticket = { id, unsubscribe: () => {} };
      pending = ticket;
      function deliver() {
        if (pending !== ticket || !hidden || !result) return;
        cancel();
        void notify(result).catch(() => undefined);
      }
      ticket.unsubscribe = session.subscribe(() => {
        const state = session.getSnapshot();
        if (state.running) return;
        const status = state.lastRequest?.status; // A failed retry can leave the old successful answer visible.
        if (status !== "complete" && status !== "error") {
          cancel();
          return;
        }
        result = status;
        ticket.unsubscribe();
        deliver();
      });
      try {
        await hide();
        hidden = true;
        deliver();
      } catch (error) {
        if (pending === ticket) cancel();
        throw error;
      }
    },
  };
}
