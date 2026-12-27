/**
 * One create at a time, across CalNav views, and the memory of a create that may have happened.
 * Pure (no Raycast imports), so `npx tsx src/create-slot.test.ts` tests the rules.
 */

export interface Attempt {
  phase: "signing-in" | "sending";
  abandoned: boolean;
}

let current: Attempt | undefined;

/** Takes the one-create slot, or undefined when another create holds it. Synchronous, so a second key press can't slip in. */
export function claim(phase: Attempt["phase"]): Attempt | undefined {
  if (current) return undefined;
  current = { phase, abandoned: false };
  return current;
}

/** The attempt holding the slot, if any. */
export function holder(): Attempt | undefined {
  return current;
}

export function release(a: Attempt): void {
  if (current === a) current = undefined;
}

/**
 * Cancel from the toast. Only while signing in: once the insert is on its way it can't be called
 * back, so a late Cancel leaves the slot held and says so (false).
 */
export function cancel(a: Attempt): boolean {
  if (a.phase !== "signing-in" || a.abandoned) return false;
  a.abandoned = true;
  release(a);
  return true;
}

/**
 * Before each sign-in, which can wait on the browser forever. With its view gone (a 401 after the
 * view closed), nobody could cancel it, so it's abandoned instead: nothing was created, and the slot
 * is freed (false).
 */
export function startSigningIn(a: Attempt, viewOpen: boolean): boolean {
  if (!viewOpen || a.abandoned) {
    a.abandoned = true;
    release(a);
    return false;
  }
  a.phase = "signing-in";
  return true;
}

/** Right before the insert is sent: false when the attempt was abandoned, so nothing is sent. */
export function startSending(a: Attempt): boolean {
  if (a.abandoned) return false;
  a.phase = "sending";
  return true;
}

/** The view closed: a sign-in is abandoned and frees the slot at once; a send finishes first. */
export function viewClosed(a: Attempt | undefined): void {
  if (a && a.phase === "signing-in") {
    a.abandoned = true;
    release(a);
  }
}

/* ------------------------------------------------------------------ *
 * A create that may have happened
 * ------------------------------------------------------------------ */

export interface MaybeCreated {
  title: string;
  start: Date;
}

/**
 * Set when Google may have created an event without CalNav hearing back. Module-level, so the
 * next ↵ or ⌘↵ asks first even from a new view (Esc, then ⌘N again).
 */
let maybe: MaybeCreated | undefined;

export function maybeCreated(): MaybeCreated | undefined {
  return maybe;
}

export function rememberMaybeCreated(m: MaybeCreated): void {
  maybe = m;
}

export function forgetMaybeCreated(): void {
  maybe = undefined;
}

/* ------------------------------------------------------------------ *
 * The create view's lifecycle
 * ------------------------------------------------------------------ */

/**
 * The create view's mount effect (for `useEffect(…, [])`): marks the view open, and on close a
 * sign-in in flight is abandoned, which frees the slot, and `onAbandoned` hides its toast. `open`
 * is set on every mount, not only cleared on unmount: React's development build mounts, unmounts
 * and mounts again, and a flag that was only ever cleared read "closed" from the first render,
 * which cancelled every ⌘↵ before it signed in (found in RAY-7's live test).
 */
export function viewLifecycle(
  open: { current: boolean },
  mine: { current: Attempt | undefined },
  onAbandoned: () => void,
): () => () => void {
  return () => {
    open.current = true;
    return () => {
      open.current = false;
      const a = mine.current;
      viewClosed(a);
      if (a?.abandoned) onAbandoned();
    };
  };
}
